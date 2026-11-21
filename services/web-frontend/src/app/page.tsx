import { connection } from 'next/server';

export default async function HomePage() {
  await connection();
  return <main><h1>Undangan Pernikahan</h1></main>;
}
