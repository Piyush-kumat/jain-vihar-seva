import Console from './components/Console';
import LoginView from './components/LoginView';
import { useSession } from './session';

export default function App() {
  const { session } = useSession();

  return (
    <div className="min-h-dvh">
      <div className="h-1.5 bg-sunset" />
      {session ? <Console session={session} /> : <LoginView />}
    </div>
  );
}
