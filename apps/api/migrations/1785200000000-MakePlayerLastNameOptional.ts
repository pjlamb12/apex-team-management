import { MigrationInterface, QueryRunner } from 'typeorm';

export class MakePlayerLastNameOptional1785200000000 implements MigrationInterface {
  name = 'MakePlayerLastNameOptional1785200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "players" ALTER COLUMN "last_name" DROP NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "players" ALTER COLUMN "last_name" SET DEFAULT ''
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "players" SET "last_name" = '' WHERE "last_name" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "players" ALTER COLUMN "last_name" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "players" ALTER COLUMN "last_name" SET NOT NULL
    `);
  }
}
