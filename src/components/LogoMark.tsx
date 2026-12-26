import { LOGO_SMALL_SRC, LOGO_SRC, LOGO_ALT } from '../brand';

// The mark itself lives in src/brand.ts: change the file there and the header, the tab icon and the app
// icon follow.
export function LogoMark({ small = false }: { small?: boolean }) {
  return (
    <img className={small ? 'logo-mark logo-mark--small' : 'logo-mark'} src={small ? LOGO_SMALL_SRC : LOGO_SRC} alt={LOGO_ALT} width="39" height="39" />
  );
}
