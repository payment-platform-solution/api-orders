import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Mensagens cujo efeito já foi gravado, por consumidor. */
@Entity('processed_messages')
export class ProcessedMessageOrmEntity {
  @PrimaryColumn({ type: 'varchar', length: 100, primaryKeyConstraintName: 'pk_processed_messages' })
  consumer: string;

  @PrimaryColumn({
    name: 'message_id',
    type: 'varchar',
    length: 255,
    primaryKeyConstraintName: 'pk_processed_messages',
  })
  messageId: string;

  @Column({ name: 'processed_at', type: 'timestamptz', default: () => 'now()' })
  processedAt: Date;
}
