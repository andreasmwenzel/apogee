import '@fontsource-variable/inter-tight'
import '@fontsource/space-mono/latin-400.css'
import '../kit/tokens.css'
import { mount } from 'svelte'
import { required } from '../../required.ts'
import Structure from './Structure.svelte'

mount(Structure, { target: required(document.getElementById('instruments')) })
