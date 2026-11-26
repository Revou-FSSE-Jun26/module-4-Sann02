import { FormEvent, useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_ORIGIN ?? 'http://localhost:3001';
type Board = { id: string; name: string };
type Column = { id: string; name: string };
type Card = { id: string; title: string; column_id: string; rank_key: string };

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const csrf=document.cookie.split('; ').find(part=>part.startsWith('csrf='))?.slice(5);
  const headers:Record<string,string>={'Content-Type':'application/json',...(init.headers as Record<string,string>|undefined)};
  if(csrf) headers['X-CSRF-Token']=decodeURIComponent(csrf);
  const response = await fetch(`${API}${path}`, { ...init, credentials: 'include', headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message ?? data.error?.code ?? `Request failed (${response.status})`);
  return data as T;
}

export function App() {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [boards, setBoards] = useState<Board[]>([]);
  const [activeBoard, setActiveBoard] = useState<Board | null>(null);
  const [columns, setColumns] = useState<Column[]>([]);
  const [columnId, setColumnId] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [message, setMessage] = useState('');
  const [verificationToken, setVerificationToken] = useState<string | null>(null);

  useEffect(() => {
    const token = new URLSearchParams(location.search).get('token');
    if (location.pathname === '/verify' && token) {
      setVerificationToken(token);
      setMessage('Confirm your email address to finish registration.');
    }
  }, []);

  async function confirmVerification() {
    if(!verificationToken) return;
    try {
      await request('/auth/verify', { method: 'POST', body: JSON.stringify({ token:verificationToken }) });
      setVerificationToken(null); setMessage('Email verified. You can log in now.'); history.replaceState({}, '', '/'); setMode('login');
    } catch(error) { setMessage((error as Error).message); }
  }

  async function authenticate(event: FormEvent) {
    event.preventDefault(); setMessage('');
    try {
      if (mode === 'register') {
        await request('/auth/register', { method: 'POST', body: JSON.stringify({ displayName, email, password }) });
        setMessage('If the address can be registered, a verification message will be sent.');
      } else {
        await request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        setBoards(await request<Board[]>('/boards'));
      }
    } catch (error) { setMessage((error as Error).message); }
  }

  async function createBoard(event: FormEvent) {
    event.preventDefault();
    try {
      const board = await request<Board>('/boards', { method: 'POST', body: JSON.stringify({ name: new FormData(event.currentTarget as HTMLFormElement).get('boardName') }) });
      await request(`/boards/${board.id}/columns`, { method:'POST', body:JSON.stringify({name:'To Do'}) });
      setBoards(await request<Board[]>('/boards'));
      await openBoard(board);
    } catch(error) { setMessage((error as Error).message); }
  }

  async function openBoard(board: Board) {
    try {
      const data=await request<Board & {columns:Column[];cards:Card[]}>(`/boards/${board.id}`);
      setActiveBoard(board); setColumns(data.columns); setColumnId(data.columns[0]?.id ?? ''); setCards(data.cards.filter(card=>card.column_id===data.columns[0]?.id));
    } catch(error) { setMessage((error as Error).message); }
  }

  async function addColumn(event: FormEvent) {
    event.preventDefault();
    try {
      const name=String(new FormData(event.currentTarget as HTMLFormElement).get('columnName')??'');
      await request(`/boards/${activeBoard!.id}/columns`,{method:'POST',body:JSON.stringify({name})});
      const data=await request<Board & {columns:Column[];cards:Card[]}>(`/boards/${activeBoard!.id}`);
      setColumns(data.columns); setColumnId(data.columns.at(-1)?.id??columnId); setCards(data.cards.filter(card=>card.column_id===data.columns.at(-1)?.id));
    } catch(error) { setMessage((error as Error).message); }
  }

  function selectColumn(id: string) {
    setColumnId(id);
    if(activeBoard) void request<Board & {columns:Column[];cards:Card[]}>(`/boards/${activeBoard.id}`).then(data=>setCards(data.cards.filter(card=>card.column_id===id))).catch(error=>setMessage((error as Error).message));
  }

  async function createCard(event: FormEvent) {
    event.preventDefault();
    try {
      const form = event.currentTarget as HTMLFormElement;
      const card = await request<Card>(`/boards/${activeBoard!.id}/columns/${columnId}/cards`, { method:'POST', body:JSON.stringify({title:new FormData(form).get('cardTitle')}) });
      setCards([...cards,card]); form.reset();
    } catch(error) { setMessage((error as Error).message); }
  }

  async function move(card: Card, position: number, destinationId = columnId) {
    try {
      const updated = await request<Card>(`/cards/${card.id}/move`, { method:'POST', body:JSON.stringify({columnId:destinationId,position}) });
      if(destinationId!==columnId) setCards(items=>items.filter(item=>item.id!==card.id));
      else setCards((items) => { const next=items.filter(item=>item.id!==card.id); next.splice(position,0,updated); return next; });
      setMessage(`Moved ${card.title} to ${columns.find(item=>item.id===destinationId)?.name}, position ${position+1} of ${destinationId===columnId?cards.length:cards.length+1}.`);
    } catch(error) { setMessage((error as Error).message); }
  }

  if (activeBoard) return <main className="shell">
    <header><h1>{activeBoard.name}</h1><button onClick={()=>setActiveBoard(null)}>Boards</button></header>
    <section className="column"><nav>{columns.map(column=><button key={column.id} aria-pressed={column.id===columnId} onClick={()=>selectColumn(column.id)}>{column.name}</button>)}</nav><form onSubmit={addColumn}><input name="columnName" required maxLength={50} placeholder="New column"/><button>Add column</button></form><h2>{columns.find(column=>column.id===columnId)?.name}</h2><form onSubmit={createCard}><input name="cardTitle" required maxLength={200} placeholder="Card title"/><button>Create card</button></form>
      <ol>{cards.map((card,index)=><li key={card.id}><span>{card.title}</span><div className="moves"><button disabled={index===0} onClick={()=>move(card,index-1)}>Move up</button><button disabled={index===cards.length-1} onClick={()=>move(card,index+1)}>Move down</button><select aria-label={`Move ${card.title} to column`} defaultValue="" onChange={event=>{if(event.target.value) void move(card,0,event.target.value);event.target.value='';}}><option value="">Move to...</option>{columns.filter(column=>column.id!==columnId).map(column=><option value={column.id} key={column.id}>{column.name}</option>)}</select></div></li>)}</ol>
    </section><p role="status" aria-live="polite">{message}</p>
  </main>;

  if(verificationToken) return <main className="shell"><h1>Verify your email</h1><p role="status" aria-live="polite">{message}</p><button onClick={()=>void confirmVerification()}>Confirm email</button></main>;

  if (boards.length) return <main className="shell"><h1>Your boards</h1><ul>{boards.map(board=><li key={board.id}><button onClick={()=>void openBoard(board)}>{board.name}</button></li>)}</ul><form onSubmit={createBoard}><input name="boardName" required maxLength={100} placeholder="New board name"/><button>Create board</button></form><p role="status" aria-live="polite">{message}</p></main>;

  return <main className="shell"><h1>RevoTask</h1><nav><button onClick={()=>{setMode('register');setMessage('')}}>Register</button><button onClick={()=>{setMode('login');setMessage('')}}>Log in</button></nav>
    <form onSubmit={authenticate} className="auth">
      {mode==='register'&&<label>Display name<input value={displayName} onChange={e=>setDisplayName(e.target.value)} required maxLength={50}/></label>}
      <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254}/></label>
      <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} maxLength={128}/></label>
      <button>{mode==='register'?'Create account':'Log in'}</button>
    </form><p role="status" aria-live="polite">{message}</p>
  </main>;
}
