import { GoogleButton } from './GoogleButton';
import { MsButton } from './MsButton';
import { ConsentLine } from './ConsentLine';

// The sign-in block: the terms line first, then the two providers. Both buttons stay disabled until it is ticked.
export function SignInOptions({ mode = 'signin' }: { mode?: 'link' | 'signin' | 'welcome' }) {
  return (
    <>
      <ConsentLine />
      <GoogleButton mode={mode} />
      <MsButton />
    </>
  );
}
