import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLeagueDatesAndSeasonJerseyDefaults1785300000000 implements MigrationInterface {
  name = 'AddLeagueDatesAndSeasonJerseyDefaults1785300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "leagues" ADD COLUMN IF NOT EXISTS "start_date" date`);
    await queryRunner.query(`ALTER TABLE "leagues" ADD COLUMN IF NOT EXISTS "end_date" date`);
    await queryRunner.query(
      `ALTER TABLE "seasons" ADD COLUMN IF NOT EXISTS "default_home_color" character varying`
    );
    await queryRunner.query(
      `ALTER TABLE "seasons" ADD COLUMN IF NOT EXISTS "default_away_color" character varying`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "seasons" DROP COLUMN IF EXISTS "default_away_color"`);
    await queryRunner.query(`ALTER TABLE "seasons" DROP COLUMN IF EXISTS "default_home_color"`);
    await queryRunner.query(`ALTER TABLE "leagues" DROP COLUMN IF EXISTS "end_date"`);
    await queryRunner.query(`ALTER TABLE "leagues" DROP COLUMN IF EXISTS "start_date"`);
  }
}
