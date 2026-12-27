import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { startPageTrack, trackPath } from '../lib/pageTrack';

// Records each navigation for the owner's visits view. Mounted once, inside the router.
export function PageTracker() {
  const { pathname, search } = useLocation();
  useEffect(() => { startPageTrack(); }, []);
  useEffect(() => { trackPath(pathname + search); }, [pathname, search]);
  return null;
}
