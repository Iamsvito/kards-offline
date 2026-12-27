/** 連線聊天。只在兩個人之間傳，不影響對局，也不會進重播。 */
export const CHAT_MAX = 200;
/** 畫面和存檔最多留幾則 */
export const CHAT_KEEP = 200;
export interface ChatLine { id: string; mine: boolean; text: string; at: number; /** 自己送的：對方收到了沒 */ got: boolean }

/** 整理成一行：拿掉控制字元和會弄亂文字方向的符號，太長就截斷。空的回傳空字串 */
export function cleanChat(text: string): string {
  const flat = text.replace(/\s+/g, ' ').replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').trim();
  return [...flat].slice(0, CHAT_MAX).join('').trim();
}
/** 加一則；代號重複的忽略，超過上限就丟掉最舊的 */
export const addLine = (list: ChatLine[], line: ChatLine): ChatLine[] => (list.some((x) => x.id === line.id && x.mine === line.mine) ? list : [...list, line].slice(-CHAT_KEEP));
export const markGot = (list: ChatLine[], id: string): ChatLine[] => list.map((x) => (x.mine && x.id === id && !x.got ? { ...x, got: true } : x));

/** 一段時間內最多幾則，超過就擋下 */
export class RateLimit {
  private times: number[] = [];
  constructor(private readonly max: number, private readonly span: number) {}
  take(now = Date.now()): boolean {
    this.times = this.times.filter((t) => now - t < this.span);
    if (this.times.length >= this.max) return false;
    this.times.push(now); return true;
  }
}
