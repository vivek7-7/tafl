# Regular Expression Visualizer

A premium web application for visualizing Deterministic Finite Automata (DFA), generating strings from regular expressions, and checking regex equivalence.

## Features

- 🎲 **String Generator**: Generate and test strings matching your regex
- ⚖️ **Equivalence Checker**: Compare two regex with dual DFA visualization
- 🎨 **Beautiful UI**: Dark theme with smooth animations
- 🔄 **Interactive DFA**: Draggable states, zoom, pan, and live simulation
- ⚡ **Real-time Validation**: Instant feedback on regex syntax

## Deployment on Vercel

### Method 1: Deploy via GitHub

1. **Push to GitHub:**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/regex-visualizer.git
   git push -u origin main
   ```

2. **Deploy on Vercel:**
   - Go to [vercel.com](https://vercel.com)
   - Click "New Project"
   - Import your GitHub repository
   - Vercel will auto-detect Vite configuration
   - Click "Deploy"

### Method 2: Deploy via Vercel CLI

```bash
npm install -g vercel
vercel login
vercel
```

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start development server:**
   ```bash
   npm run dev
   ```

3. **Build for production:**
   ```bash
   npm run build
   ```

4. **Preview production build:**
   ```bash
   npm run preview
   ```

## Regex Notation

- `+` → Union (a+b means "a OR b")
- `*` → Kleene Star (a* means "zero or more a's")
- `ab` → Concatenation (a then b)
- `( )` → Grouping

## Example Patterns

- `(a+b)*` - Zero or more of (a or b)
- `a*b*` - Zero or more a's, then zero or more b's
- `(a+b)*abb` - Any a's and b's, ending with "abb"

## Tech Stack

- React 18
- Vite
- Tailwind CSS
- Framer Motion (animations)
- D3.js (graph visualization)
- Canvas Confetti (celebration effects)

## License

MIT
