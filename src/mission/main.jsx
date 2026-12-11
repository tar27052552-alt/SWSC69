import React from 'react';
import { createRoot } from 'react-dom/client';
import MissionApp from './MissionApp';
import './mission.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <MissionApp />
  </React.StrictMode>
);
