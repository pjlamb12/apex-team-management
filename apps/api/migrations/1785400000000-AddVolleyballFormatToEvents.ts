import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVolleyballFormatToEvents1785400000000 implements MigrationInterface {
  name = 'AddVolleyballFormatToEvents1785400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "best_of_sets" integer`);
    await queryRunner.query(`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "set_score_goal" integer`);
    await queryRunner.query(`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "win_by_two" boolean`);
    await queryRunner.query(`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "point_cap" integer`);
    await queryRunner.query(
      `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "deciding_set_score_goal" integer`
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "deciding_set_point_cap" integer`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN IF EXISTS "deciding_set_point_cap"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN IF EXISTS "deciding_set_score_goal"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN IF EXISTS "point_cap"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN IF EXISTS "win_by_two"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN IF EXISTS "set_score_goal"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN IF EXISTS "best_of_sets"`);
  }
}
