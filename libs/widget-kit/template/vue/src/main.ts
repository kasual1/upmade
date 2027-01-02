import { createApp } from 'vue';
import App from './App.vue';
import './styles.css';
import { widget } from './widget';

const main = document.body.appendChild(document.createElement('main'));
createApp(App).mount(main);
widget.ready();
