import { mount } from 'svelte'
import { required } from '../../../src/required.ts'
import Lab from './Lab.svelte'
mount(Lab, { target: required(document.getElementById('app')) })
