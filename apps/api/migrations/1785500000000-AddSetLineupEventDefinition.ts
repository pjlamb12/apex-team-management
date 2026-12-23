import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSetLineupEventDefinition1785500000000 implements MigrationInterface {
  name = 'AddSetLineupEventDefinition1785500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const result = await queryRunner.query(
      `SELECT "event_definitions" FROM "sports" WHERE "name" = 'Volleyball'`
    );
    if (result && result.length > 0) {
      const defs = result[0].event_definitions || [];

      const setLineupDef = {
        type: 'SET_LINEUP',
        payloadSchema: {
          type: 'object',
          properties: {
            slots: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  slotIndex: { type: 'integer' },
                  playerId: { type: 'string' },
                  positionName: { type: 'string' },
                },
                required: ['slotIndex', 'playerId'],
                additionalProperties: true,
              },
            },
            liberoId: { type: ['string', 'null'] },
          },
          required: ['slots'],
          additionalProperties: true,
        },
      };

      if (!defs.some((d: any) => d.type === 'SET_LINEUP')) {
        defs.push(setLineupDef);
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
      const filtered = defs.filter((d: any) => d.type !== 'SET_LINEUP');
      await queryRunner.query(
        `UPDATE "sports" SET "event_definitions" = $1 WHERE "name" = 'Volleyball'`,
        [JSON.stringify(filtered)]
      );
    }
  }
}
