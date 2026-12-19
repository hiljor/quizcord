import { z } from "zod";

/**
 * A Discord id (guild, user, role, channel, message).
 *
 * Snowflakes are 64-bit integers, larger than a JavaScript `number` can hold exactly, so they are
 * always kept as strings and never converted to numbers (ADR-021).
 */
export const snowflakeSchema = z
  .string()
  .regex(/^\d{17,20}$/, "Expected a Discord id: 17 to 20 digits")
  .brand<"Snowflake">();

export type Snowflake = z.infer<typeof snowflakeSchema>;

export function isSnowflake(value: unknown): value is Snowflake {
  return snowflakeSchema.safeParse(value).success;
}

/** Parses a value into a Snowflake, throwing when it is not one (numbers are always rejected). */
export function toSnowflake(value: unknown): Snowflake {
  return snowflakeSchema.parse(value);
}
