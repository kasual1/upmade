import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { widget } from './widget';

const main = document.body.appendChild(document.createElement('main'));
createRoot(main).render(createElement(App, { onReady: widget.ready }));
