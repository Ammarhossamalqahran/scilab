import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { dueIds, readCards } from '../data/flashcards';

// Home-page nudge: how many missed slides are due for review today. Reads the review list that is already
// kept on this device (flashcards in localStorage). Stores nothing new and sends nothing.
export function DueCards() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [n] = useState(() => dueIds(readCards()).length);
  const [hidden, setHidden] = useState(false);
  if (n === 0 || hidden) return null;
  return (
    <div className="due-cards" role="status">
      <span>{ar ? `عندك ${n} شريحة غلطت فيها ووقت مراجعتها جه.` : `${n} slide${n === 1 ? '' : 's'} you missed ${n === 1 ? 'is' : 'are'} due for review.`}</span>
      <Link className="button button-primary" to="/study?scope=weak">{ar ? 'راجعها دلوقتي' : 'Review now'}</Link>
      <button type="button" className="quiet-button" onClick={() => setHidden(true)}>{ar ? 'إخفاء' : 'Hide'}</button>
    </div>
  );
}
