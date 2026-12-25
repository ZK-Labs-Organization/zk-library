declare const LIBRARY_API_BASE: string;
declare const LIBRARY_API_MODE: string;

export const API_BASE = LIBRARY_API_BASE;
export const REMOTE_API = LIBRARY_API_MODE === 'remote' || (LIBRARY_API_MODE !== 'local' &&
  !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(API_BASE));
