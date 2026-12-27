import { useLayoutEffect, type CSSProperties } from 'react';
import { getItem, useLibrary } from '../../app/libraryStore';
import { pictureFor } from '../../app/media';
import type { Route } from '../../app/router';
import type { Picture } from '../../media/types';

/** 圖片加上暗色，填滿外層 */
export function BackdropView({ picture: p }: { picture: Picture }) {
  return <div className="backdrop-fill" style={{ '--dim': p.dim } as CSSProperties}><img src={p.src} alt="" draggable={false} style={{ objectPosition: `${p.x}% ${p.y}%` }} /></div>;
}
/** 整個畫面的背景圖片。放在畫面內容前面，樣式表用「後面的兄弟元素」把各畫面的底色拿掉。 */
export function Backdrop({ route }: { route: Route }) {
  const theme = useLibrary((s) => s.theme);
  useLibrary((s) => s.items);
  const p = pictureFor(route, theme, (id) => getItem('image', id)?.image);
  const dim = p?.dim ?? 0;
  // 主選單的面板不在這個元素裡，所以暗度也要放在最外層
  useLayoutEffect(() => { document.documentElement.style.setProperty('--menu-dim', String(dim)); }, [dim]);
  return p ? <div className="backdrop" aria-hidden="true"><BackdropView picture={p} /></div> : null;
}
