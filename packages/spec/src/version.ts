/**
 * Spec major version this code draws. Minor versions only add optional fields; a reader that meets
 * a higher major version shows the edition's stored image instead (03 §2).
 */
export const SPEC_MAJOR = 2;
export const SPEC_VERSION = `${SPEC_MAJOR}.0`;

/** Whether this code can draw a spec of `version` (absent: written before versions were stamped). */
export const readableSpec = (version: string | undefined) =>
  version === undefined || Number.parseInt(version, 10) <= SPEC_MAJOR;
