import { mount } from 'svelte';
import App from './App.svelte';
import './styles.css';
import { widget } from './widget';

const main = document.body.appendChild(document.createElement('main'));
mount(App, { target: main });
widget.ready();
