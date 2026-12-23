import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBlockAssistEventDefinition1785600000000 implements MigrationInterface {
  name = 'AddBlockAssistEventDefinition1785600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const result = await queryRunner.query(
      `SELECT "event_definitions" FROM "sports" WHERE "name" = 'Volleyball'`
    );
    if (result && result.length > 0) {
      const defs = result[0].event_definitions || [];

      const blockAssistDef = {
        type: 'BLOCK_ASSIST',
        payloadSchema: {
          type: 'object',
          properties: {
            playerId: { type: 'string', format: 'uuid' },
          },
          required: ['playerId'],
          additionalProperties: true,
        },
      };

      if (!defs.some((d: any) => d.type === 'BLOCK_ASSIST')) {
        defs.push(blockAssistDef);
        await queryRunner.query(
          `UPDATE "sports" SET "event_definitions" = $1 WHERE "name" = 'Volleyball'`,
          [JSON.stringify(defs)]
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const result = await queryRunner.query(
      `SELECT "event_definitions" FROM "sports" WHERE "name" = 'Volleyball'`
    );
    if (result && result.length > 0) {
      const defs = result[0].event_definitions || [];
      const filtered = defs.filter((d: any) => d.type !== 'BLOCK_ASSIST');
      await queryRunner.query(
        `UPDATE "sports" SET "event_definitions" = $1 WHERE "name" = 'Volleyball'`,
        [JSON.stringify(filtered)]
      );
    }
  }
}
