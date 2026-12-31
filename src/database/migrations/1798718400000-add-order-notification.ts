import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderNotification1798718400000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // Os DEFAULT de correlation_id e status_changed_at só preenchem os pedidos que já existem.
    await queryRunner.query(`
      ALTER TABLE orders
        ADD COLUMN notified_at       timestamptz,
        ADD COLUMN notify_attempts   integer     NOT NULL DEFAULT 0,
        ADD COLUMN next_notify_at    timestamptz NOT NULL DEFAULT now(),
        ADD COLUMN correlation_id    uuid        NOT NULL DEFAULT gen_random_uuid(),
        ADD COLUMN status_changed_at timestamptz NOT NULL DEFAULT now()
    `);
    await queryRunner.query('UPDATE orders SET status_changed_at = created_at');
    await queryRunner.query(`
      ALTER TABLE orders
        ALTER COLUMN correlation_id    DROP DEFAULT,
        ALTER COLUMN status_changed_at DROP DEFAULT
    `);
    await queryRunner.query(
      'CREATE INDEX ix_orders_pending_notification ON orders (next_notify_at) WHERE notified = false',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX ix_orders_pending_notification');
    await queryRunner.query(`
      ALTER TABLE orders
        DROP COLUMN notified_at,
        DROP COLUMN notify_attempts,
        DROP COLUMN next_notify_at,
        DROP COLUMN correlation_id,
        DROP COLUMN status_changed_at
    `);
  }
}
