import Status from './status';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
export default async function Page({params}){return <Status token={(await params).token}/>;}
