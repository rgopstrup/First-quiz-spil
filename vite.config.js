import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative stier, så appen virker på GitHub Pages uanset repositoriets navn.
export default defineConfig({ base: './', plugins: [react()] })
