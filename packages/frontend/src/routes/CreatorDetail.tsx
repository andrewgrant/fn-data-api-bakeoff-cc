import { useParams } from 'react-router-dom';

export function CreatorDetail() {
  const { code } = useParams<{ code: string }>();
  return (
    <div>
      <h1>Creator {code}</h1>
      <p>Creator page — coming soon.</p>
    </div>
  );
}
