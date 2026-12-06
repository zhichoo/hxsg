import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { loadCustomAssets, loadGameContentOverrides } from './gameContent';

async function bootstrap() {
  // 先同步 GM 后台维护的内容覆盖层与自定义素材，确保新增的道具、地图、野怪、NPC 在首屏可见。
  await Promise.all([loadGameContentOverrides(), loadCustomAssets()]);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
