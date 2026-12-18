/**
 * 最小 `pg` 类型声明（3.2.1）
 *
 * 为什么手写：`@types/pg` 在本机 npm 源上下载失败（502 Bad Gateway），
 * 而 `tests/pg/real-pg.test.ts` 只需要 `Client` 的连接/查询/关闭三件事。
 * 只声明用到的形状，不假装覆盖 node-postgres 的全部 API。
 */
declare module "pg" {
  export type QueryResult<T> = { rows: T[] };
  export class Client {
    constructor(config?: { connectionString?: string });
    connect(): Promise<void>;
    query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
    end(): Promise<void>;
  }
}