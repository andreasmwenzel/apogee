import '@fontsource-variable/inter-tight'
import '@fontsource/space-mono/latin-400.css'
import { mount } from 'svelte'
import { required } from '../../required.ts'
import Gallery from './Gallery.svelte'

mount(Gallery, { target: required(document.getElementById('controls')) })
