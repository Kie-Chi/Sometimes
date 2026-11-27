import pino from "pino";

export const createLogger = (level = "info") => pino({ level });
export type Logger = ReturnType<typeof createLogger>;
