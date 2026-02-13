import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import HelpApp from './HelpApp';
import './help.css';

const root = document.getElementById('root');

if (root) {
  createRoot(root).render(
    <React.StrictMode>
      <BrowserRouter>
        <HelpApp />
      </BrowserRouter>
    </React.StrictMode>
  );
}
