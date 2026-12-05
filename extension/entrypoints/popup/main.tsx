import ReactDOM from 'react-dom/client';
import Popup from './Popup';
import './style.css';
const root = document.getElementById('root');
if (!root) throw new Error('Không tìm thấy popup root');
ReactDOM.createRoot(root).render(<Popup/>);
