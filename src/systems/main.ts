import { mount } from 'svelte'
import '@fontsource-variable/inter-tight'
import '@fontsource-variable/orbitron'
import '@fontsource/space-mono/400.css'
import './style.css'
import Picker from './Picker.svelte'
import { required } from '../required.ts'

mount(Picker, { target: required(document.getElementById('app')) })
