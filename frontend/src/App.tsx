import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import ProgramacionLineal from './Dashboard';
import Redes from './pages/Redes';
import Inventario from './pages/Inventario';
import './index.css';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<ProgramacionLineal />} />
          <Route path="/redes" element={<Redes />} />
          <Route path="/inventario" element={<Inventario />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
