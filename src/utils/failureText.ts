/** 保存の失敗で画面に出す文。例外の英語や内部の符号は出さず、日本語の案内があるときだけ使う。 */
export const failureText = (result: { detail?: string }, fallback: string): string =>
  result.detail && !/^[\x20-\x7e]+$/.test(result.detail) ? result.detail : fallback;
