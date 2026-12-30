export type D1Row = Record<string, string | number | null>;

export declare function configuredD1DatabaseId(): string;
export declare function splitSqlStatements(sql: string): string[];
export declare function parseRawD1Rows<Row = D1Row>(rawJson: string): Row[];
export declare function runLocalD1Query<Row = D1Row>(sql: string): Row[];
