export const ENVS = ['local', 'test', 'production'] as const;
export type Env = (typeof ENVS)[number];

export type IConfig = {
  /** Token for admin endpoints (adding words), empty = admin endpoints disabled */
  adminToken: string;
  cookieSecret: string;
  databaseUrl: string;
  env: Env;
  host: string;
  logLevel: string;
  port: number;
  /** Absolute path of the public/ folder with static files */
  publicDir: string;
  /** Built dictionary (word<TAB>common), imported on start when the dictionary table is empty */
  wordsFile: string;
};
