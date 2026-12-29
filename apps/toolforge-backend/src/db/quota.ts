import type {
  Pool,
  PoolConnection,
  ResultSetHeader,
  RowDataPacket,
} from "mysql2/promise";
import {
  type BudgetSnapshot,
  budgetError,
  type Ledger,
  type Outcome,
  type QuotaPolicy,
  quotaView,
  type Reservation,
  requireCredit,
  settlement,
  utcDay,
} from "../quota.js";
import { ApiError } from "../util/errors.js";

function budgetSnapshot(
  policy: QuotaPolicy,
  day: string,
  {
    spent,
    held,
    exposure,
    service,
  }: { spent: number; held: number; exposure: number; service: number },
): BudgetSnapshot {
  return {
    quota: quotaView(policy, day, spent, held, exposure, service),
    providerTokens: Math.max(0, policy.dailyProviderTokens - exposure),
    serviceMicros: Math.max(0, policy.dailyCostMicros - service),
  };
}

function checkReservation(
  policy: QuotaPolicy,
  day: string,
  call: Reservation,
  totals: { spent: number; held: number; exposure: number; service: number },
) {
  const { quota, providerTokens, serviceMicros } = budgetSnapshot(
    policy,
    day,
    totals,
  );
  requireCredit(quota, call.kind === "repair" ? 0 : call.tokens);
  if (call.tokens > providerTokens || call.micros > serviceMicros)
    throw budgetError();
}

function stale() {
  return new ApiError(
    409,
    "JOB_STALE",
    "The worker no longer owns this chunk.",
  );
}

async function transaction(
  pool: Pool,
  work: (connection: PoolConnection) => Promise<void>,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await work(connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function summary(db: Pool | PoolConnection, userId: string, day: string) {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT COALESCE(SUM(charged_tokens),0) spent,
      COALESCE(SUM(IF(status='reserved' AND kind<>'repair',reserved_tokens,0)),0) held,
      COALESCE(SUM(exposure_tokens),0) exposure,
      COALESCE((SELECT committed_micros FROM service_budget WHERE budget_day=?),0) service
      FROM model_calls WHERE user_id=? AND budget_day=?`,
    [day, userId, day],
  );
  const row = rows[0];
  if (!row) throw new Error("Missing quota totals");
  return {
    spent: Number(row.spent),
    held: Number(row.held),
    exposure: Number(row.exposure),
    service: Number(row.service),
  };
}

export class MariaLedger implements Ledger {
  constructor(private readonly pool: Pool) {}
  async snapshot(userId: string, policy: QuotaPolicy) {
    const day = utcDay();
    return budgetSnapshot(policy, day, await summary(this.pool, userId, day));
  }
  async balance(userId: string, policy: QuotaPolicy) {
    return (await this.snapshot(userId, policy)).quota;
  }
  async reserve(call: Reservation, policy: QuotaPolicy) {
    await transaction(this.pool, async (db) => {
      // Serialize this account before the first consistent read. No DB locks during HTTP.
      await db.execute("SELECT id FROM users WHERE id=? FOR UPDATE", [
        call.userId,
      ]);
      const [claims] = await db.execute<RowDataPacket[]>(
        `SELECT j.id FROM jobs j JOIN job_chunks c ON c.job_id=j.id
          WHERE j.id=? AND j.user_id=? AND j.lease_owner=? AND j.lease_expires_at>NOW(3)
          AND j.status='running' AND j.cancel_requested_at IS NULL
          AND c.chunk_id=? AND c.status='translating' FOR UPDATE`,
        [call.jobId, call.userId, call.claimOwner, call.chunkId],
      );
      if (!claims.length) throw stale();
      const day = utcDay();
      const totals = await summary(db, call.userId, day);
      checkReservation(policy, day, call, totals);
      await db.execute(
        "INSERT INTO service_budget (budget_day) VALUES (?) ON DUPLICATE KEY UPDATE budget_day=VALUES(budget_day)",
        [day],
      );
      const [result] = await db.execute<ResultSetHeader>(
        "UPDATE service_budget SET committed_micros=committed_micros+? WHERE budget_day=? AND committed_micros+?<=?",
        [call.micros, day, call.micros, policy.dailyCostMicros],
      );
      if (!result.affectedRows) throw budgetError();
      await db.execute(
        `INSERT INTO model_calls (id,user_id,job_id,chunk_id,model,kind,budget_day,reserved_tokens,output_limit,
          reserved_micros,exposure_tokens,committed_micros,status,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'reserved',UTC_TIMESTAMP(3))`,
        [
          call.id,
          call.userId,
          call.jobId,
          call.chunkId,
          call.model,
          call.kind,
          day,
          call.tokens,
          call.outputLimit,
          call.micros,
          call.tokens,
          call.micros,
        ],
      );
    });
  }
  async settle(id: string, outcome: Outcome) {
    await transaction(this.pool, async (db) => {
      const [rows] = await db.execute<RowDataPacket[]>(
        `SELECT kind,reserved_tokens,reserved_micros,DATE_FORMAT(budget_day,'%Y-%m-%d') AS day
          FROM model_calls WHERE id=? AND status='reserved' FOR UPDATE`,
        [id],
      );
      const row = rows[0];
      if (!row) return;
      const hold = {
        kind: row.kind,
        tokens: Number(row.reserved_tokens),
        micros: Number(row.reserved_micros),
      };
      const { charged, micros, exposure } = settlement(hold, outcome);
      const { usage } = outcome;
      await db.execute(
        `UPDATE model_calls SET status=?,generation_id=?,prompt_tokens=?,completion_tokens=?,total_tokens=?,
          cost_usd=?,charged_tokens=?,exposure_tokens=?,committed_micros=?,settled_at=UTC_TIMESTAMP(3) WHERE id=?`,
        [
          outcome.status,
          outcome.generationId ?? null,
          usage?.promptTokens ?? null,
          usage?.completionTokens ?? null,
          usage?.totalTokens ?? null,
          usage?.cost ?? outcome.reportedCost ?? null,
          charged,
          exposure,
          micros,
          id,
        ],
      );
      await db.execute(
        "UPDATE service_budget SET committed_micros=committed_micros-?+? WHERE budget_day=?",
        [hold.micros, micros, row.day],
      );
    });
  }

  async sweep(retentionDays: number) {
    // All supported request timeouts are <= 10 minutes. A crashed worker may have sent the request.
    await this.pool.execute(`UPDATE model_calls SET status='unknown',settled_at=UTC_TIMESTAMP(3)
      WHERE status='reserved' AND created_at<UTC_TIMESTAMP(3)-INTERVAL 15 MINUTE`);
    await this.pool.execute(
      "DELETE FROM model_calls WHERE budget_day<UTC_DATE()-INTERVAL ? DAY AND status<>'reserved'",
      [retentionDays],
    );
    await this.pool.execute(
      "DELETE FROM service_budget WHERE budget_day<UTC_DATE()-INTERVAL ? DAY",
      [retentionDays],
    );
  }
}

export class MemoryLedger implements Ledger {
  constructor(private readonly owns: (call: Reservation) => boolean) {}
  readonly calls = new Map<
    string,
    { day: string; call: Reservation; outcome?: Outcome }
  >();
  private totals(userId: string, day: string) {
    let spent = 0,
      held = 0,
      exposure = 0,
      service = 0;
    for (const entry of this.calls.values()) {
      if (entry.day !== day) continue;
      const { call, outcome } = entry;
      const result = outcome && settlement(call, outcome);
      service += result?.micros ?? call.micros;
      if (call.userId !== userId) continue;
      spent += result?.charged ?? 0;
      if (!outcome && call.kind !== "repair") held += call.tokens;
      exposure += result?.exposure ?? call.tokens;
    }
    return { spent, held, exposure, service };
  }
  async snapshot(userId: string, policy: QuotaPolicy) {
    const day = utcDay();
    return budgetSnapshot(policy, day, this.totals(userId, day));
  }
  async balance(userId: string, policy: QuotaPolicy) {
    return (await this.snapshot(userId, policy)).quota;
  }
  async reserve(call: Reservation, policy: QuotaPolicy) {
    if (!this.owns(call) || this.calls.has(call.id)) throw stale();
    const day = utcDay();
    checkReservation(policy, day, call, this.totals(call.userId, day));
    this.calls.set(call.id, { day, call });
  }
  async settle(id: string, outcome: Outcome) {
    const entry = this.calls.get(id);
    if (entry && !entry.outcome) entry.outcome = outcome;
  }
}
