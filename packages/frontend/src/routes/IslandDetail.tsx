import { useParams } from 'react-router-dom';

export function IslandDetail() {
  const { code } = useParams<{ code: string }>();
  return (
    <div>
      <h1>Island {code}</h1>
      <p>Detail page — coming soon.</p>
    </div>
  );
}
