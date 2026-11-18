import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import { PixelScene } from './components/PixelScene';

export const Splash = () => (
  <main className="splash-screen">
    <h1>whats-in-da-box?</h1>
    <div className="splash-art">
      <PixelScene
        compact
        input={{ tool: 'scan', yaw: 26, pitch: 8, offset: 0 }}
      />
    </div>
    <button
      className="primary-button splash-play"
      onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
    >
      Play
    </button>
  </main>
);
const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
