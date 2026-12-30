import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { startMagnets } from './components/Effects.tsx';
import './index.css';

startMagnets();
createRoot(document.getElementById('root')!).render(<App />);
