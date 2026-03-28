import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import * as d3 from 'd3';
import { Play, Pause, SkipForward, RotateCcw, Copy, Check, Zap, Turtle, Grid3x3, Sparkles, Info, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';

// ==================== REGEX VALIDATION ====================

function validateRegex(regex) {
  if (!regex || regex.length === 0) {
    return { valid: false, error: 'Regex cannot be empty' };
  }
  
  // Check for valid characters only (a-z, A-Z, +, *, (, ))
  const validChars = /^[a-zA-Z+*()]+$/;
  if (!validChars.test(regex)) {
    return { valid: false, error: 'Invalid characters. Use only a-z, A-Z, +, *, (, )' };
  }
  
  // Check balanced parentheses
  let parenCount = 0;
  for (const char of regex) {
    if (char === '(') parenCount++;
    if (char === ')') parenCount--;
    if (parenCount < 0) {
      return { valid: false, error: 'Unmatched closing parenthesis' };
    }
  }
  if (parenCount !== 0) {
    return { valid: false, error: 'Unmatched opening parenthesis' };
  }
  
  // Check for operators at invalid positions
  if (regex[0] === '+' || regex[0] === '*') {
    return { valid: false, error: 'Cannot start with operator + or *' };
  }
  if (regex[regex.length - 1] === '+') {
    return { valid: false, error: 'Cannot end with + operator' };
  }
  
  // Check for consecutive operators (except *)
  for (let i = 0; i < regex.length - 1; i++) {
    if (regex[i] === '+' && (regex[i + 1] === '+' || regex[i + 1] === '*')) {
      return { valid: false, error: 'Invalid operator sequence' };
    }
  }
  
  return { valid: true, error: '' };
}

// Display regex with superscript Kleene star
function formatRegexDisplay(regex) {
  return regex.split('').map((char, i) => {
    if (char === '*') {
      return <sup key={i} className="text-white">*</sup>;
    }
    return <span key={i}>{char}</span>;
  });
}

// ==================== REGEX TO DFA ALGORITHMS ====================

class NFAState {
  constructor(id) {
    this.id = id;
    this.transitions = {}; // { symbol: [states] }
    this.epsilonTransitions = [];
    this.isAccept = false;
  }
}

class DFAState {
  constructor(id, nfaStates = []) {
    this.id = id;
    this.nfaStates = nfaStates;
    this.transitions = {}; // { symbol: state }
    this.isAccept = false;
  }
}

// Parse regex and build NFA
function regexToNFA(regex) {
  let stateCounter = 0;
  
  function newState() {
    return new NFAState(stateCounter++);
  }
  
  function parseAtom(pos) {
    if (pos >= regex.length) return null;
    
    const char = regex[pos];
    if (char === '(') {
      return parseUnion(pos + 1);
    } else if (char !== '+' && char !== '*' && char !== ')') {
      const start = newState();
      const end = newState();
      start.transitions[char] = [end];
      return { start, end, nextPos: pos + 1 };
    }
    return null;
  }
  
  function parseStar(pos) {
    const atom = parseAtom(pos);
    if (!atom) return null;
    
    let { start, end, nextPos } = atom;
    
    if (nextPos < regex.length && regex[nextPos] === '*') {
      const newStart = newState();
      const newEnd = newState();
      
      newStart.epsilonTransitions.push(start);
      newStart.epsilonTransitions.push(newEnd);
      end.epsilonTransitions.push(start);
      end.epsilonTransitions.push(newEnd);
      
      return { start: newStart, end: newEnd, nextPos: nextPos + 1 };
    }
    
    return { start, end, nextPos };
  }
  
  function parseConcat(pos) {
    const first = parseStar(pos);
    if (!first) return null;
    
    let current = first;
    
    while (current.nextPos < regex.length) {
      const char = regex[current.nextPos];
      if (char === ')' || char === '+') break;
      
      const next = parseStar(current.nextPos);
      if (!next) break;
      
      current.end.epsilonTransitions.push(next.start);
      current = { start: current.start, end: next.end, nextPos: next.nextPos };
    }
    
    return current;
  }
  
  function parseUnion(pos) {
    const left = parseConcat(pos);
    if (!left) return null;
    
    let nextPos = left.nextPos;
    
    if (nextPos < regex.length && regex[nextPos] === '+') {
      const right = parseUnion(nextPos + 1);
      if (!right) return left;
      
      const start = newState();
      const end = newState();
      
      start.epsilonTransitions.push(left.start);
      start.epsilonTransitions.push(right.start);
      left.end.epsilonTransitions.push(end);
      right.end.epsilonTransitions.push(end);
      
      nextPos = right.nextPos;
      
      if (nextPos < regex.length && regex[nextPos] === ')') {
        nextPos++;
      }
      
      return { start, end, nextPos };
    }
    
    if (nextPos < regex.length && regex[nextPos] === ')') {
      return { ...left, nextPos: nextPos + 1 };
    }
    
    return left;
  }
  
  const result = parseUnion(0);
  if (!result) return null;
  
  result.end.isAccept = true;
  return result;
}

// Epsilon closure
function epsilonClosure(states) {
  const closure = new Set(states);
  const stack = [...states];
  
  while (stack.length > 0) {
    const state = stack.pop();
    for (const nextState of state.epsilonTransitions) {
      if (!closure.has(nextState)) {
        closure.add(nextState);
        stack.push(nextState);
      }
    }
  }
  
  return Array.from(closure);
}

// NFA to DFA conversion
function nfaToDFA(nfa, alphabet) {
  if (!nfa) return null;
  
  const dfaStates = [];
  const dfaStateMap = new Map();
  let dfaStateCounter = 0;
  
  function getStateId(nfaStates) {
    const key = nfaStates.map(s => s.id).sort().join(',');
    if (dfaStateMap.has(key)) {
      return dfaStateMap.get(key);
    }
    const newState = new DFAState(`q${dfaStateCounter++}`, nfaStates);
    newState.isAccept = nfaStates.some(s => s.isAccept);
    dfaStates.push(newState);
    dfaStateMap.set(key, newState);
    return newState;
  }
  
  const startClosure = epsilonClosure([nfa.start]);
  const startState = getStateId(startClosure);
  
  const unmarked = [startState];
  const marked = new Set();
  
  while (unmarked.length > 0) {
    const currentDFAState = unmarked.pop();
    if (marked.has(currentDFAState)) continue;
    marked.add(currentDFAState);
    
    for (const symbol of alphabet) {
      const reachable = [];
      for (const nfaState of currentDFAState.nfaStates) {
        if (nfaState.transitions[symbol]) {
          reachable.push(...nfaState.transitions[symbol]);
        }
      }
      
      if (reachable.length > 0) {
        const closure = epsilonClosure(reachable);
        const nextDFAState = getStateId(closure);
        currentDFAState.transitions[symbol] = nextDFAState;
        
        if (!marked.has(nextDFAState)) {
          unmarked.push(nextDFAState);
        }
      }
    }
  }
  
  return { states: dfaStates, start: startState, alphabet };
}

// Minimize DFA with dead state
function minimizeDFA(dfa) {
  if (!dfa || !dfa.states || dfa.states.length === 0) return dfa;
  
  const states = dfa.states;
  const alphabet = dfa.alphabet;
  
  // Add dead state if needed for undefined transitions
  let hasDeadState = false;
  const deadState = new DFAState('qDEAD');
  deadState.isAccept = false;
  
  // Check if we need a dead state
  for (const state of states) {
    for (const symbol of alphabet) {
      if (!state.transitions[symbol]) {
        hasDeadState = true;
        break;
      }
    }
    if (hasDeadState) break;
  }
  
  // Add dead state to states array if needed
  const allStates = hasDeadState ? [...states, deadState] : states;
  
  // Make sure all transitions are defined (point to dead state if undefined)
  if (hasDeadState) {
    for (const state of allStates) {
      for (const symbol of alphabet) {
        if (!state.transitions[symbol]) {
          state.transitions[symbol] = deadState;
        }
      }
    }
  }
  
  // Partition into accept and non-accept states
  let partitions = [
    allStates.filter(s => s.isAccept),
    allStates.filter(s => !s.isAccept)
  ].filter(p => p.length > 0);
  
  let changed = true;
  while (changed) {
    changed = false;
    const newPartitions = [];
    
    for (const partition of partitions) {
      if (partition.length === 1) {
        newPartitions.push(partition);
        continue;
      }
      
      const groups = new Map();
      
      for (const state of partition) {
        const signature = alphabet.map(symbol => {
          const nextState = state.transitions[symbol];
          if (!nextState) return -1;
          return partitions.findIndex(p => p.includes(nextState));
        }).join(',');
        
        if (!groups.has(signature)) {
          groups.set(signature, []);
        }
        groups.get(signature).push(state);
      }
      
      const groupArrays = Array.from(groups.values());
      if (groupArrays.length > 1) {
        changed = true;
      }
      newPartitions.push(...groupArrays);
    }
    
    partitions = newPartitions;
  }
  
  // Build minimized DFA - ensure start state is q0
  const stateMap = new Map();
  const minimizedStates = [];
  
  // Find which partition contains the start state
  const startPartitionIndex = partitions.findIndex(p => p.includes(dfa.start));
  
  // Create states, ensuring start state gets q0
  partitions.forEach((partition, idx) => {
    let stateName;
    if (idx === startPartitionIndex) {
      stateName = 'q0';
    } else if (partition.includes(deadState)) {
      stateName = 'qDEAD';
    } else {
      // Assign numbers, skipping 0 which is reserved for start
      const offset = idx < startPartitionIndex ? idx + 1 : idx;
      stateName = `q${offset}`;
    }
    
    const newState = new DFAState(stateName);
    newState.isAccept = partition[0].isAccept;
    minimizedStates.push({ newState, oldStates: partition });
    
    partition.forEach(oldState => {
      stateMap.set(oldState, newState);
    });
  });
  
  // Build transitions
  minimizedStates.forEach(({ newState, oldStates }) => {
    const representative = oldStates[0];
    for (const symbol of alphabet) {
      if (representative.transitions[symbol]) {
        newState.transitions[symbol] = stateMap.get(representative.transitions[symbol]);
      }
    }
  });
  
  const minimizedStart = stateMap.get(dfa.start);
  
  return {
    states: minimizedStates.map(m => m.newState),
    start: minimizedStart,
    alphabet
  };
}
  
  return {
    states: minimizedStates.map(m => m.newState),
    start: minimizedStart,
    alphabet
  };
}

// Get alphabet from regex
function getAlphabet(regex) {
  const chars = new Set();
  for (const char of regex) {
    if (char !== '+' && char !== '*' && char !== '(' && char !== ')') {
      chars.add(char);
    }
  }
  return Array.from(chars).sort();
}

// Build DFA from regex
function buildDFA(regex) {
  try {
    const alphabet = getAlphabet(regex);
    const nfa = regexToNFA(regex);
    if (!nfa) return null;
    
    const dfa = nfaToDFA(nfa, alphabet);
    if (!dfa) return null;
    
    return minimizeDFA(dfa);
  } catch (e) {
    console.error('Error building DFA:', e);
    return null;
  }
}

// Simulate string on DFA
function simulateDFA(dfa, input) {
  if (!dfa || !dfa.start) return { accepted: false, path: [] };
  
  let currentState = dfa.start;
  const path = [currentState];
  
  for (const char of input) {
    if (!currentState.transitions[char]) {
      return { accepted: false, path, failedAt: char };
    }
    currentState = currentState.transitions[char];
    path.push(currentState);
  }
  
  return { accepted: currentState.isAccept, path };
}

// Generate strings from DFA
function generateStrings(dfa, count, minLen, maxLen, charSet) {
  if (!dfa || !dfa.start) return [];
  
  const strings = new Set();
  const queue = [{ state: dfa.start, str: '' }];
  
  while (queue.length > 0 && strings.size < count) {
    const { state, str } = queue.shift();
    
    if (str.length >= minLen && str.length <= maxLen && state.isAccept) {
      strings.add(str);
    }
    
    if (str.length < maxLen) {
      for (const char of charSet) {
        if (state.transitions[char]) {
          queue.push({ state: state.transitions[char], str: str + char });
        }
      }
    }
  }
  
  return Array.from(strings).slice(0, count);
}

// Check equivalence
function checkEquivalence(dfa1, dfa2) {
  if (!dfa1 || !dfa2) return { equivalent: false };
  
  // Simple structural comparison
  if (dfa1.states.length !== dfa2.states.length) {
    return { equivalent: false, reason: 'Different number of states' };
  }
  
  // Find a counterexample by exploring strings
  const alphabet = [...new Set([...dfa1.alphabet, ...dfa2.alphabet])];
  const maxLen = 10;
  
  for (let len = 0; len <= maxLen; len++) {
    const strings = generateAllStrings(alphabet, len);
    for (const str of strings) {
      const result1 = simulateDFA(dfa1, str);
      const result2 = simulateDFA(dfa2, str);
      
      if (result1.accepted !== result2.accepted) {
        return {
          equivalent: false,
          counterexample: str,
          dfa1Accepts: result1.accepted,
          dfa2Accepts: result2.accepted
        };
      }
    }
  }
  
  return { equivalent: true };
}

function generateAllStrings(alphabet, length) {
  if (length === 0) return [''];
  const strings = [];
  const shorter = generateAllStrings(alphabet, length - 1);
  for (const str of shorter) {
    for (const char of alphabet) {
      strings.push(str + char);
    }
  }
  return strings;
}

// ==================== COMPONENTS ====================

// DFA Graph Visualization Component
function DFAGraph({ dfa, activeState, activeTransition, onStateClick, height = 400, currentString = '', currentCharIndex = -1 }) {
  const svgRef = useRef();
  const [positions, setPositions] = useState({});
  const [dragging, setDragging] = useState(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  
  useEffect(() => {
    if (!dfa || !dfa.states) return;
    
    // Initial layout in a circle
    const radius = 120;
    const centerX = 250;
    const centerY = height / 2;
    
    const newPositions = {};
    dfa.states.forEach((state, i) => {
      const angle = (i / dfa.states.length) * 2 * Math.PI - Math.PI / 2;
      newPositions[state.id] = {
        x: centerX + radius * Math.cos(angle),
        y: centerY + radius * Math.sin(angle)
      };
    });
    
    setPositions(newPositions);
  }, [dfa, height]);
  
  useEffect(() => {
    if (!dfa || !svgRef.current || Object.keys(positions).length === 0) return;
    
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    
    const g = svg.append('g')
      .attr('transform', `translate(${transform.x}, ${transform.y}) scale(${transform.scale})`);
    
    // Draw transitions with combined labels
    const transitionMap = new Map();
    dfa.states.forEach(state => {
      Object.entries(state.transitions).forEach(([symbol, nextState]) => {
        const key = `${state.id}->${nextState.id}`;
        if (!transitionMap.has(key)) {
          transitionMap.set(key, { from: state, to: nextState, symbols: [] });
        }
        transitionMap.get(key).symbols.push(symbol);
      });
    });
    
    transitionMap.forEach(trans => {
      const fromPos = positions[trans.from.id];
      const toPos = positions[trans.to.id];
      
      if (!fromPos || !toPos) return;
      
      const isActive = activeTransition &&
        activeTransition.from === trans.from.id &&
        activeTransition.to === trans.to.id;
      
      // Self-loop - positioned at top to avoid intersections
      if (trans.from === trans.to) {
        const loopSize = 40;
        const loopY = fromPos.y - 30; // Position above the state
        
        g.append('path')
          .attr('d', `M ${fromPos.x - 15} ${fromPos.y - 22}
                      Q ${fromPos.x} ${loopY - loopSize}
                        ${fromPos.x + 15} ${fromPos.y - 22}`)
          .attr('fill', 'none')
          .attr('stroke', isActive ? '#06b6d4' : '#9ca3af')
          .attr('stroke-width', isActive ? 3 : 2.5)
          .attr('marker-end', 'url(#arrowhead)')
          .style('filter', isActive ? 'drop-shadow(0 0 8px #06b6d4)' : 'none');
        
        // Label ON the loop - positioned above
        g.append('text')
          .attr('x', fromPos.x)
          .attr('y', loopY - loopSize - 5)
          .attr('text-anchor', 'middle')
          .attr('fill', '#fff')
          .attr('font-size', '18px')
          .attr('font-weight', 'bold')
          .attr('font-family', 'monospace')
          .style('paint-order', 'stroke')
          .style('stroke', '#000')
          .style('stroke-width', '4px')
          .style('stroke-linejoin', 'round')
          .text(trans.symbols.join(','));
      } else {
        // Curved line
        const dx = toPos.x - fromPos.x;
        const dy = toPos.y - fromPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const curve = 20;
        
        const midX = (fromPos.x + toPos.x) / 2;
        const midY = (fromPos.y + toPos.y) / 2;
        const perpX = -dy / dist * curve;
        const perpY = dx / dist * curve;
        
        // Calculate adjusted start and end points (outside the circles)
        const radius = 25;
        const angle = Math.atan2(dy, dx);
        const startX = fromPos.x + radius * Math.cos(angle);
        const startY = fromPos.y + radius * Math.sin(angle);
        const endX = toPos.x - radius * Math.cos(angle);
        const endY = toPos.y - radius * Math.sin(angle);
        
        const path = g.append('path')
          .attr('d', `M ${startX} ${startY}
                      Q ${midX + perpX} ${midY + perpY}
                        ${endX} ${endY}`)
          .attr('fill', 'none')
          .attr('stroke', isActive ? '#06b6d4' : '#9ca3af')
          .attr('stroke-width', isActive ? 3 : 2.5)
          .attr('marker-end', 'url(#arrowhead)')
          .style('filter', isActive ? 'drop-shadow(0 0 8px #06b6d4)' : 'none');
        
        // Particle animation on active transition
        if (isActive) {
          const pathNode = path.node();
          const length = pathNode.getTotalLength();
          
          for (let i = 0; i < 3; i++) {
            const circle = g.append('circle')
              .attr('r', 3)
              .attr('fill', '#06b6d4')
              .style('filter', 'drop-shadow(0 0 4px #06b6d4)');
            
            const animate = () => {
              const duration = 1000;
              const offset = (i / 3) * duration;
              
              circle
                .attr('opacity', 0)
                .transition()
                .delay(offset)
                .duration(0)
                .attr('opacity', 1)
                .transition()
                .duration(duration)
                .ease(d3.easeLinear)
                .attrTween('transform', () => {
                  return (t) => {
                    const point = pathNode.getPointAtLength(t * length);
                    return `translate(${point.x}, ${point.y})`;
                  };
                })
                .on('end', animate);
            };
            
            animate();
          }
        }
        
        // Label ON the arrow (at midpoint of curve)
        g.append('text')
          .attr('x', midX + perpX)
          .attr('y', midY + perpY - 5)
          .attr('text-anchor', 'middle')
          .attr('fill', '#fff')
          .attr('font-size', '18px')
          .attr('font-weight', 'bold')
          .attr('font-family', 'monospace')
          .style('paint-order', 'stroke')
          .style('stroke', '#000')
          .style('stroke-width', '4px')
          .style('stroke-linejoin', 'round')
          .text(trans.symbols.join(','));
      }
    });
    
    // Show current string being processed
    if (currentString && currentCharIndex >= 0) {
      const stringDisplay = g.append('g')
        .attr('transform', `translate(${centerX - 100}, 30)`);
      
      stringDisplay.append('rect')
        .attr('x', -10)
        .attr('y', -25)
        .attr('width', 220)
        .attr('height', 40)
        .attr('fill', '#1f2937')
        .attr('stroke', '#6b7280')
        .attr('stroke-width', 2)
        .attr('rx', 8);
      
      stringDisplay.append('text')
        .attr('x', 0)
        .attr('y', 0)
        .attr('fill', '#9ca3af')
        .attr('font-size', '12px')
        .attr('font-weight', 'bold')
        .text('Processing:');
      
      const chars = currentString.split('');
      chars.forEach((char, i) => {
        stringDisplay.append('text')
          .attr('x', 75 + i * 20)
          .attr('y', 0)
          .attr('fill', i === currentCharIndex ? '#fbbf24' : i < currentCharIndex ? '#10b981' : '#6b7280')
          .attr('font-size', '18px')
          .attr('font-weight', 'bold')
          .attr('font-family', 'monospace')
          .style('filter', i === currentCharIndex ? 'drop-shadow(0 0 4px #fbbf24)' : 'none')
          .text(char);
      });
    }
    
    // Draw states
    dfa.states.forEach(state => {
      const pos = positions[state.id];
      if (!pos) return;
      
      const isActive = activeState === state.id;
      const isStart = state === dfa.start;
      
      const stateGroup = g.append('g')
        .attr('transform', `translate(${pos.x}, ${pos.y})`)
        .style('cursor', 'pointer');
      
      const isDeadState = state.id === 'qDEAD';
      
      // Glow effect for active state
      if (isActive) {
        stateGroup.append('circle')
          .attr('r', 35)
          .attr('fill', '#fbbf24')
          .attr('opacity', 0.3)
          .transition()
          .duration(500)
          .attr('r', 40)
          .attr('opacity', 0)
          .on('end', function repeat() {
            d3.select(this)
              .attr('r', 35)
              .attr('opacity', 0.3)
              .transition()
              .duration(500)
              .attr('r', 40)
              .attr('opacity', 0)
              .on('end', repeat);
          });
      }
      
      // Main circle - dead state is lighter gray
      stateGroup.append('circle')
        .attr('r', 25)
        .attr('fill', isActive ? '#fbbf24' : isDeadState ? '#1f2937' : state.isAccept ? '#065f46' : '#374151')
        .attr('stroke', isStart ? '#3b82f6' : isDeadState ? '#4b5563' : state.isAccept ? '#10b981' : '#6b7280')
        .attr('stroke-width', isStart ? 3 : 2)
        .style('filter', state.isAccept ? 'drop-shadow(0 0 8px #10b981)' : isActive ? 'drop-shadow(0 0 8px #fbbf24)' : 'none')
        .style('opacity', isDeadState ? 0.5 : 1);
      
      // Double circle for accept states (CRITICAL FIX)
      if (state.isAccept) {
        stateGroup.append('circle')
          .attr('r', 30)
          .attr('fill', 'none')
          .attr('stroke', '#10b981')
          .attr('stroke-width', 2)
          .style('filter', 'drop-shadow(0 0 6px #10b981)');
      }
      
      // State label
      stateGroup.append('text')
        .attr('text-anchor', 'middle')
        .attr('dy', 5)
        .attr('fill', '#f3f4f6')
        .attr('font-size', '14px')
        .attr('font-weight', 'bold')
        .text(state.id);
      
      // Start arrow
      if (isStart) {
        const arrowLength = 50;
        g.append('line')
          .attr('x1', pos.x - arrowLength)
          .attr('y1', pos.y)
          .attr('x2', pos.x - 28)
          .attr('y2', pos.y)
          .attr('stroke', '#3b82f6')
          .attr('stroke-width', 3)
          .attr('marker-end', 'url(#arrowhead-blue)');
        
        g.append('text')
          .attr('x', pos.x - arrowLength - 10)
          .attr('y', pos.y)
          .attr('text-anchor', 'end')
          .attr('dy', 5)
          .attr('fill', '#3b82f6')
          .attr('font-size', '14px')
          .attr('font-weight', 'bold')
          .text('start');
      }
    });
    
    // Define arrowheads
    const defs = svg.append('defs');
    
    defs.append('marker')
      .attr('id', 'arrowhead')
      .attr('markerWidth', 12)
      .attr('markerHeight', 12)
      .attr('refX', 10)
      .attr('refY', 4)
      .attr('orient', 'auto')
      .append('polygon')
      .attr('points', '0 0, 12 4, 0 8')
      .attr('fill', '#9ca3af');
    
    defs.append('marker')
      .attr('id', 'arrowhead-blue')
      .attr('markerWidth', 12)
      .attr('markerHeight', 12)
      .attr('refX', 10)
      .attr('refY', 4)
      .attr('orient', 'auto')
      .append('polygon')
      .attr('points', '0 0, 12 4, 0 8')
      .attr('fill', '#3b82f6');
    
  }, [dfa, positions, activeState, activeTransition, transform]);
  
  // Handle drag
  const handleMouseDown = (e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left - transform.x) / transform.scale;
    const y = (e.clientY - rect.top - transform.y) / transform.scale;
    
    // Find clicked state
    const clickedState = dfa?.states.find(state => {
      const pos = positions[state.id];
      if (!pos) return false;
      const dist = Math.sqrt((x - pos.x) ** 2 + (y - pos.y) ** 2);
      return dist < 25;
    });
    
    if (clickedState) {
      setDragging({ state: clickedState.id, offsetX: x - positions[clickedState.id].x, offsetY: y - positions[clickedState.id].y });
    }
  };
  
  const handleMouseMove = (e) => {
    if (!dragging) return;
    
    const rect = svgRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left - transform.x) / transform.scale;
    const y = (e.clientY - rect.top - transform.y) / transform.scale;
    
    setPositions(prev => ({
      ...prev,
      [dragging.state]: {
        x: x - dragging.offsetX,
        y: y - dragging.offsetY
      }
    }));
  };
  
  const handleMouseUp = () => {
    setDragging(null);
  };
  
  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setTransform(prev => ({
      ...prev,
      scale: Math.max(0.5, Math.min(3, prev.scale * delta))
    }));
  };
  
  const autoLayout = () => {
    if (!dfa) return;
    
    const radius = 120;
    const centerX = 250;
    const centerY = height / 2;
    
    const newPositions = {};
    dfa.states.forEach((state, i) => {
      const angle = (i / dfa.states.length) * 2 * Math.PI - Math.PI / 2;
      newPositions[state.id] = {
        x: centerX + radius * Math.cos(angle),
        y: centerY + radius * Math.sin(angle)
      };
    });
    
    setPositions(newPositions);
  };
  
  const resetView = () => {
    setTransform({ x: 0, y: 0, scale: 1 });
  };
  
  return (
    <div className="relative">
      <svg
        ref={svgRef}
        width="100%"
        height={height}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        className="bg-gray-900/30 rounded-lg border border-gray-700"
      />
      <div className="absolute bottom-4 right-4 flex gap-2">
        <button
          onClick={autoLayout}
          className="px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg flex items-center gap-2 transition-all hover:scale-105 shadow-lg"
        >
          <Grid3x3 size={16} />
          Auto-Layout
        </button>
        <button
          onClick={resetView}
          className="px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg flex items-center gap-2 transition-all hover:scale-105 shadow-lg"
        >
          <RotateCcw size={16} />
          Reset View
        </button>
      </div>
    </div>
  );
}

// Main App Component
export default function RegexVisualizer() {
  const [activeTab, setActiveTab] = useState('generator');
  const [showGuide, setShowGuide] = useState(false);
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-purple-900 to-gray-900 text-white p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-8"
        >
          <h1 className="text-5xl font-bold mb-4 bg-gradient-to-r from-purple-400 via-pink-400 to-blue-400 bg-clip-text text-transparent">
            Regular Expression Visualizer
          </h1>
          <p className="text-gray-300 text-lg">
            Visualize DFAs, Generate Strings, and Check Equivalence
          </p>
        </motion.div>
        
        {/* Guide Toggle */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
          className="mb-6"
        >
          <button
            onClick={() => setShowGuide(!showGuide)}
            className="w-full px-6 py-4 bg-gradient-to-r from-blue-600/20 to-purple-600/20 border border-blue-500/30 rounded-xl flex items-center justify-between hover:border-blue-400/50 transition-all"
          >
            <div className="flex items-center gap-3">
              <Info size={24} className="text-blue-400" />
              <span className="text-lg font-semibold">How to Use This App</span>
            </div>
            {showGuide ? <ChevronUp size={24} /> : <ChevronDown size={24} />}
          </button>
          
          <AnimatePresence>
            {showGuide && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-4 p-6 bg-gray-800/50 border border-gray-700 rounded-xl backdrop-blur">
                  <h3 className="text-xl font-bold mb-4 text-purple-400">Regex Notation</h3>
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <div className="p-4 bg-gray-900/50 rounded-lg">
                      <code className="text-green-400">+</code> → Union (a+b means "a OR b")
                    </div>
                    <div className="p-4 bg-gray-900/50 rounded-lg">
                      <code className="text-green-400">*</code> → Kleene Star (a* means "zero or more a's")
                    </div>
                    <div className="p-4 bg-gray-900/50 rounded-lg">
                      <code className="text-green-400">ab</code> → Concatenation (a then b)
                    </div>
                    <div className="p-4 bg-gray-900/50 rounded-lg">
                      <code className="text-green-400">( )</code> → Grouping
                    </div>
                  </div>
                  
                  <h3 className="text-xl font-bold mb-4 text-purple-400">Example Patterns</h3>
                  <div className="space-y-2">
                    <div className="p-3 bg-gray-900/50 rounded-lg flex justify-between items-center">
                      <code className="text-yellow-400">(a+b)*</code>
                      <span className="text-gray-400">Zero or more of (a or b)</span>
                    </div>
                    <div className="p-3 bg-gray-900/50 rounded-lg flex justify-between items-center">
                      <code className="text-yellow-400">a*b*</code>
                      <span className="text-gray-400">Zero or more a's, then zero or more b's</span>
                    </div>
                    <div className="p-3 bg-gray-900/50 rounded-lg flex justify-between items-center">
                      <code className="text-yellow-400">(a+b)*abb</code>
                      <span className="text-gray-400">Any a's and b's, ending with "abb"</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
        
        {/* Tab Navigation */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="flex gap-4 mb-8"
        >
          <button
            onClick={() => setActiveTab('generator')}
            className={`flex-1 px-8 py-4 rounded-xl font-semibold text-lg transition-all ${
              activeTab === 'generator'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 shadow-lg shadow-purple-500/50 scale-105'
                : 'bg-gray-800/50 hover:bg-gray-700/50 border border-gray-700'
            }`}
          >
            🎲 String Generator
          </button>
          <button
            onClick={() => setActiveTab('equivalence')}
            className={`flex-1 px-8 py-4 rounded-xl font-semibold text-lg transition-all ${
              activeTab === 'equivalence'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 shadow-lg shadow-purple-500/50 scale-105'
                : 'bg-gray-800/50 hover:bg-gray-700/50 border border-gray-700'
            }`}
          >
            ⚖️ Equivalence Checker
          </button>
        </motion.div>
        
        {/* Tab Content */}
        <AnimatePresence mode="wait">
          {activeTab === 'generator' ? (
            <StringGeneratorTab key="generator" />
          ) : (
            <EquivalenceCheckerTab key="equivalence" />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// String Generator Tab
function StringGeneratorTab() {
  const [regex, setRegex] = useState('(a+b)*');
  const [dfa, setDfa] = useState(null);
  const [validation, setValidation] = useState({ valid: true, error: '' });
  const [charSets, setCharSets] = useState({ az: true, AZ: false, num: false });
  const [numStrings, setNumStrings] = useState(20);
  const [minLen, setMinLen] = useState(0);
  const [maxLen, setMaxLen] = useState(5);
  const [generatedStrings, setGeneratedStrings] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [testString, setTestString] = useState('');
  const [simulationState, setSimulationState] = useState(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationSpeed, setSimulationSpeed] = useState(500);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [simulationHistory, setSimulationHistory] = useState(null);
  
  useEffect(() => {
    const val = validateRegex(regex);
    setValidation(val);
    
    if (val.valid) {
      try {
        const built = buildDFA(regex);
        setDfa(built);
      } catch (e) {
        setValidation({ valid: false, error: 'Failed to build DFA' });
        setDfa(null);
      }
    } else {
      setDfa(null);
    }
  }, [regex]);
  
  const insertSymbol = (symbol) => {
    setRegex(prev => prev + symbol);
  };
  
  const getCharSet = () => {
    let chars = '';
    if (charSets.az) chars += 'abcdefghijklmnopqrstuvwxyz';
    if (charSets.AZ) chars += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (charSets.num) chars += '0123456789';
    return chars.split('');
  };
  
  const handleGenerate = () => {
    if (!dfa) return;
    
    setGenerating(true);
    setTimeout(() => {
      const charSet = getCharSet();
      const strings = generateStrings(dfa, numStrings, minLen, maxLen, charSet);
      setGeneratedStrings(strings);
      setGenerating(false);
    }, 500);
  };
  
  const handleVerify = async () => {
    if (!dfa || !testString) return;
    
    setIsSimulating(true);
    setSimulationState(null);
    
    const chars = testString.split('');
    let currentState = dfa.start;
    const path = [currentState];
    const history = [];
    
    for (let i = 0; i < chars.length; i++) {
      const char = chars[i];
      
      setSimulationState({
        currentChar: char,
        currentCharIndex: i,
        currentState: currentState.id,
        path: path.map(s => s.id),
        processing: true,
        processedString: testString.substring(0, i)
      });
      
      history.push({
        charIndex: i,
        char: char,
        fromState: currentState.id,
        toState: currentState.transitions[char]?.id || null
      });
      
      await new Promise(resolve => setTimeout(resolve, simulationSpeed));
      
      if (!currentState.transitions[char]) {
        setSimulationState({
          accepted: false,
          failedAt: char,
          failedAtIndex: i,
          path: path.map(s => s.id),
          processing: false,
          processedString: testString.substring(0, i)
        });
        setSimulationHistory({ history, input: testString, accepted: false });
        setIsSimulating(false);
        return;
      }
      
      currentState = currentState.transitions[char];
      path.push(currentState);
    }
    
    const result = {
      accepted: currentState.isAccept,
      path: path.map(s => s.id),
      finalState: currentState.id,
      processing: false,
      processedString: testString
    };
    
    setSimulationState(result);
    setSimulationHistory({ history, input: testString, accepted: currentState.isAccept });
    
    // Confetti disabled to prevent white screen overlay
    // if (currentState.isAccept) {
    //   confetti({
    //     particleCount: 50,
    //     spread: 60,
    //     origin: { y: 0.6 },
    //     zIndex: 1
    //   });
    // }
    
    setIsSimulating(false);
  };
  
  const replaySimulation = () => {
    if (simulationHistory) {
      setTestString(simulationHistory.input);
      setTimeout(() => handleVerify(), 100);
    }
  };
  
  const copyString = (str, index) => {
    navigator.clipboard.writeText(str);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };
  
  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="space-y-6"
    >
      {/* Regex Input Panel */}
      <div className="p-6 bg-gradient-to-br from-gray-800/50 to-gray-900/50 backdrop-blur border border-gray-700 rounded-xl shadow-2xl">
        <h2 className="text-2xl font-bold mb-4 text-purple-400">Regular Expression Input</h2>
        
        <div className="mb-4">
          <label className="block text-sm text-gray-400 mb-2">Enter Regex (Kleene star * shown as superscript):</label>
          <div className="relative">
            <input
              type="text"
              value={regex}
              onChange={(e) => setRegex(e.target.value)}
              className="w-full px-4 py-4 bg-gray-900/80 border-2 border-purple-500/50 rounded-lg text-white font-mono text-2xl focus:border-purple-500 focus:ring-2 focus:ring-purple-500/50 transition-all"
              placeholder="(a+b)*"
              style={{ fontFamily: 'JetBrains Mono, monospace' }}
            />
            {/* Overlay display with superscript */}
            <div 
              className="absolute inset-0 px-4 py-4 text-2xl pointer-events-none flex items-center"
              style={{ fontFamily: 'JetBrains Mono, monospace', color: regex ? 'transparent' : '#6b7280' }}
            >
              {regex && formatRegexDisplay(regex)}
            </div>
          </div>
        </div>
        
        <div className="mt-4">
          <p className="text-sm text-gray-400 mb-2">Symbol Palette:</p>
          <div className="flex flex-wrap gap-2">
            {['a', 'b', 'c', 'd', '+', '*', '(', ')'].map(symbol => (
              <button
                key={symbol}
                onClick={() => insertSymbol(symbol)}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg font-mono text-lg transition-all hover:scale-105"
              >
                {symbol === '*' ? <span><sup>*</sup></span> : symbol}
              </button>
            ))}
            <button
              onClick={() => setRegex('')}
              className="px-4 py-2 bg-red-600/20 hover:bg-red-600/40 rounded-lg transition-all hover:scale-105"
            >
              Clear
            </button>
          </div>
        </div>
        
        <div className="mt-4">
          {!validation.valid ? (
            <div className="flex items-center gap-2 text-red-400 p-3 bg-red-900/20 rounded-lg border border-red-500/30">
              <span className="text-xl">✗</span>
              <span className="font-semibold">{validation.error}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-green-400 p-3 bg-green-900/20 rounded-lg border border-green-500/30">
              <span className="text-xl">✓</span>
              <span className="font-semibold">Valid syntax</span>
            </div>
          )}
        </div>
      </div>
      
      {/* String Generation Panel */}
      <div className="p-6 bg-gradient-to-br from-gray-800/50 to-gray-900/50 backdrop-blur border border-gray-700 rounded-xl shadow-2xl">
        <h2 className="text-2xl font-bold mb-4 text-blue-400">String Generation Settings</h2>
        
        <div className="grid grid-cols-3 gap-4 mb-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={charSets.az}
              onChange={(e) => setCharSets(prev => ({ ...prev, az: e.target.checked }))}
              className="w-5 h-5"
            />
            <span>a-z</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={charSets.AZ}
              onChange={(e) => setCharSets(prev => ({ ...prev, AZ: e.target.checked }))}
              className="w-5 h-5"
            />
            <span>A-Z</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={charSets.num}
              onChange={(e) => setCharSets(prev => ({ ...prev, num: e.target.checked }))}
              className="w-5 h-5"
            />
            <span>0-9</span>
          </label>
        </div>
        
        <div className="grid grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-sm text-gray-400 mb-2">Number of Strings</label>
            <input
              type="number"
              value={numStrings}
              onChange={(e) => setNumStrings(parseInt(e.target.value) || 0)}
              className="w-full px-4 py-2 bg-gray-900/50 border border-gray-600 rounded-lg text-white"
              min="1"
              max="100"
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-2">Min Length</label>
            <input
              type="number"
              value={minLen}
              onChange={(e) => setMinLen(parseInt(e.target.value) || 0)}
              className="w-full px-4 py-2 bg-gray-900/50 border border-gray-600 rounded-lg text-white"
              min="0"
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-2">Max Length</label>
            <input
              type="number"
              value={maxLen}
              onChange={(e) => setMaxLen(parseInt(e.target.value) || 0)}
              className="w-full px-4 py-2 bg-gray-900/50 border border-gray-600 rounded-lg text-white"
              min={minLen}
            />
          </div>
        </div>
        
        <button
          onClick={handleGenerate}
          disabled={!dfa || generating}
          className="w-full px-6 py-4 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 disabled:from-gray-600 disabled:to-gray-700 rounded-xl font-bold text-lg shadow-lg hover:shadow-purple-500/50 transition-all hover:scale-105 disabled:scale-100"
        >
          {generating ? (
            <span className="flex items-center justify-center gap-2">
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Generating...
            </span>
          ) : (
            'Generate Strings'
          )}
        </button>
        
        {generatedStrings.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6"
          >
            <h3 className="text-xl font-bold mb-4">
              Generated Strings ({generatedStrings.length} of {numStrings} requested)
            </h3>
            <div className="grid grid-cols-4 gap-4">
              {generatedStrings.map((str, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className="p-4 bg-gradient-to-br from-gray-700/50 to-gray-800/50 rounded-lg border border-gray-600 hover:border-purple-500 hover:scale-105 transition-all group"
                >
                  <div className="font-mono text-lg mb-2 break-all">{str || '(empty)'}</div>
                  <div className="text-sm text-gray-400 mb-2">Length: {str.length}</div>
                  <button
                    onClick={() => copyString(str, index)}
                    className="w-full px-3 py-1 bg-purple-600/20 hover:bg-purple-600/40 rounded flex items-center justify-center gap-2 transition-all"
                  >
                    {copiedIndex === index ? (
                      <>
                        <Check size={14} />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        Copy
                      </>
                    )}
                  </button>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </div>
      
      {/* String Verification Panel */}
      <div className="p-6 bg-gradient-to-br from-gray-800/50 to-gray-900/50 backdrop-blur border border-gray-700 rounded-xl shadow-2xl">
        <h2 className="text-2xl font-bold mb-4 text-green-400">String Verification & DFA Simulation</h2>
        
        <div className="flex gap-4 mb-4">
          <input
            type="text"
            value={testString}
            onChange={(e) => setTestString(e.target.value)}
            className="flex-1 px-4 py-3 bg-gray-900/50 border border-gray-600 rounded-lg text-white font-mono text-lg"
            placeholder="Enter test string"
            disabled={!validation.valid}
          />
          <button
            onClick={handleVerify}
            disabled={!dfa || !testString || isSimulating || !validation.valid}
            className="px-8 py-3 bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-500 hover:to-blue-500 disabled:from-gray-600 disabled:to-gray-700 rounded-lg font-bold shadow-lg transition-all hover:scale-105 disabled:scale-100 disabled:cursor-not-allowed"
          >
            {isSimulating ? 'Simulating...' : 'Verify'}
          </button>
          {simulationHistory && (
            <button
              onClick={replaySimulation}
              disabled={isSimulating}
              className="px-6 py-3 bg-purple-600 hover:bg-purple-500 disabled:bg-gray-600 rounded-lg font-bold shadow-lg transition-all hover:scale-105 disabled:scale-100 flex items-center gap-2"
              title="Replay last simulation"
            >
              <RefreshCw size={20} />
              Replay
            </button>
          )}
        </div>
        
        <div className="mb-4">
          <label className="block text-sm text-gray-400 mb-2">Simulation Speed</label>
          <div className="flex items-center gap-4">
            <Turtle size={20} />
            <input
              type="range"
              min="100"
              max="2000"
              step="100"
              value={simulationSpeed}
              onChange={(e) => setSimulationSpeed(parseInt(e.target.value))}
              className="flex-1"
            />
            <Zap size={20} />
          </div>
        </div>
        
        {dfa && (
          <DFAGraph
            dfa={dfa}
            activeState={simulationState?.currentState}
            activeTransition={
              simulationState?.processing && simulationState.path.length > 1
                ? {
                    from: simulationState.path[simulationState.path.length - 2],
                    to: simulationState.currentState
                  }
                : null
            }
            currentString={testString}
            currentCharIndex={simulationState?.currentCharIndex}
            height={400}
          />
        )}
        
        {simulationState && !simulationState.processing && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className={`mt-6 p-6 rounded-xl border-2 ${
              simulationState.accepted
                ? 'bg-green-900/20 border-green-500'
                : 'bg-red-900/20 border-red-500'
            }`}
          >
            <div className="text-2xl font-bold mb-2">
              {simulationState.accepted ? '✅ ACCEPTED' : '❌ REJECTED'}
            </div>
            <div className="text-gray-300 mb-2">
              <span className="font-semibold">Path:</span> {simulationState.path.join(' → ')}
            </div>
            {simulationState.accepted ? (
              <div className="text-green-400 mt-2">
                Successfully processed entire string: "{simulationState.processedString}"
              </div>
            ) : (
              <div className="space-y-2 mt-2">
                <div className="text-red-400">
                  Failed at character: <span className="font-bold text-xl">"{simulationState.failedAt}"</span> (position {simulationState.failedAtIndex + 1})
                </div>
                <div className="text-gray-400">
                  Successfully processed: "{simulationState.processedString}" 
                  <span className="text-red-400"> → failed on "{simulationState.failedAt}"</span>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}

// Equivalence Checker Tab
function EquivalenceCheckerTab() {
  const [regex1, setRegex1] = useState('(a+b)*');
  const [regex2, setRegex2] = useState('(b+a)*');
  const [dfa1, setDfa1] = useState(null);
  const [dfa2, setDfa2] = useState(null);
  const [validation1, setValidation1] = useState({ valid: true, error: '' });
  const [validation2, setValidation2] = useState({ valid: true, error: '' });
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [testString, setTestString] = useState('');
  const [simulation, setSimulation] = useState(null);
  const [simulationSpeed, setSimulationSpeed] = useState(500);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationHistory, setSimulationHistory] = useState(null);
  
  useEffect(() => {
    const val = validateRegex(regex1);
    setValidation1(val);
    
    if (val.valid) {
      try {
        const built = buildDFA(regex1);
        setDfa1(built);
      } catch (e) {
        setValidation1({ valid: false, error: 'Failed to build DFA' });
        setDfa1(null);
      }
    } else {
      setDfa1(null);
    }
  }, [regex1]);
  
  useEffect(() => {
    const val = validateRegex(regex2);
    setValidation2(val);
    
    if (val.valid) {
      try {
        const built = buildDFA(regex2);
        setDfa2(built);
      } catch (e) {
        setValidation2({ valid: false, error: 'Failed to build DFA' });
        setDfa2(null);
      }
    } else {
      setDfa2(null);
    }
  }, [regex2]);
  
  const handleCheck = () => {
    if (!dfa1 || !dfa2 || !validation1.valid || !validation2.valid) return;
    
    setChecking(true);
    setResult(null); // Clear previous result
    
    setTimeout(() => {
      const equivalence = checkEquivalence(dfa1, dfa2);
      setResult(equivalence);
      setChecking(false);
      
      // Confetti disabled to prevent white screen
      // if (equivalence.equivalent) {
      //   confetti({
      //     particleCount: 80,
      //     spread: 80,
      //     origin: { y: 0.5 },
      //     zIndex: 1
      //   });
      // }
    }, 1500);
  };
  
  const handleSimulate = async () => {
    if (!dfa1 || !dfa2 || !testString || !result) {
      alert('Please check equivalence first before simulating!');
      return;
    }
    
    setIsSimulating(true);
    const chars = testString.split('');
    
    let state1 = dfa1.start;
    let state2 = dfa2.start;
    const path1 = [state1];
    const path2 = [state2];
    
    for (let i = 0; i < chars.length; i++) {
      const char = chars[i];
      
      setSimulation({
        currentChar: char,
        currentCharIndex: i,
        state1: state1.id,
        state2: state2.id,
        path1: path1.map(s => s.id),
        path2: path2.map(s => s.id),
        processing: true
      });
      
      await new Promise(resolve => setTimeout(resolve, simulationSpeed));
      
      if (state1.transitions[char]) {
        state1 = state1.transitions[char];
        path1.push(state1);
      }
      
      if (state2.transitions[char]) {
        state2 = state2.transitions[char];
        path2.push(state2);
      }
    }
    
    const simResult = {
      accepted1: state1.isAccept,
      accepted2: state2.isAccept,
      path1: path1.map(s => s.id),
      path2: path2.map(s => s.id),
      finalState1: state1.id,
      finalState2: state2.id,
      processing: false
    };
    
    setSimulation(simResult);
    setSimulationHistory({ input: testString, ...simResult });
    
    // Confetti disabled to prevent white screen
    // if (state1.isAccept && state2.isAccept) {
    //   confetti({
    //     particleCount: 50,
    //     spread: 60,
    //     origin: { y: 0.6 },
    //     zIndex: 1
    //   });
    // }
    
    setIsSimulating(false);
  };
  
  const replaySimulation = () => {
    if (simulationHistory) {
      setTestString(simulationHistory.input);
      setTimeout(() => handleSimulate(), 100);
    }
  };
  
  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      {/* Dual Input Panel */}
      <div className="grid grid-cols-2 gap-6">
        <div className="p-6 bg-gradient-to-br from-blue-900/20 to-gray-900/50 backdrop-blur border border-blue-700/30 rounded-xl shadow-2xl">
          <h2 className="text-2xl font-bold mb-4 text-blue-400">Regex 1</h2>
          
          <div className="mb-4">
            <label className="block text-sm text-gray-400 mb-2">Enter Regex:</label>
            <div className="relative">
              <input
                type="text"
                value={regex1}
                onChange={(e) => setRegex1(e.target.value)}
                className="w-full px-4 py-3 bg-gray-900/80 border-2 border-blue-500/50 rounded-lg text-white font-mono text-xl focus:border-blue-500 focus:ring-2 focus:ring-blue-500/50 transition-all"
                placeholder="(a+b)*"
                style={{ fontFamily: 'JetBrains Mono, monospace' }}
              />
              <div 
                className="absolute inset-0 px-4 py-3 text-xl pointer-events-none flex items-center"
                style={{ fontFamily: 'JetBrains Mono, monospace', color: regex1 ? 'transparent' : '#6b7280' }}
              >
                {regex1 && formatRegexDisplay(regex1)}
              </div>
            </div>
          </div>
          
          <div className="flex flex-wrap gap-2 mb-4">
            {['a', 'b', 'c', 'd', '+', '*', '(', ')'].map(symbol => (
              <button
                key={symbol}
                onClick={() => setRegex1(prev => prev + symbol)}
                className="px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg font-mono transition-all hover:scale-105 text-sm"
              >
                {symbol === '*' ? <span><sup>*</sup></span> : symbol}
              </button>
            ))}
            <button
              onClick={() => setRegex1('')}
              className="px-3 py-2 bg-red-600/20 hover:bg-red-600/40 rounded-lg transition-all text-sm"
            >
              Clear
            </button>
          </div>
          <div>
            {!validation1.valid ? (
              <div className="text-red-400 text-sm p-2 bg-red-900/20 rounded border border-red-500/30">
                ✗ {validation1.error}
              </div>
            ) : (
              <div className="text-green-400 text-sm p-2 bg-green-900/20 rounded border border-green-500/30">
                ✓ Valid
              </div>
            )}
          </div>
        </div>
        
        <div className="p-6 bg-gradient-to-br from-purple-900/20 to-gray-900/50 backdrop-blur border border-purple-700/30 rounded-xl shadow-2xl">
          <h2 className="text-2xl font-bold mb-4 text-purple-400">Regex 2</h2>
          
          <div className="mb-4">
            <label className="block text-sm text-gray-400 mb-2">Enter Regex:</label>
            <div className="relative">
              <input
                type="text"
                value={regex2}
                onChange={(e) => setRegex2(e.target.value)}
                className="w-full px-4 py-3 bg-gray-900/80 border-2 border-purple-500/50 rounded-lg text-white font-mono text-xl focus:border-purple-500 focus:ring-2 focus:ring-purple-500/50 transition-all"
                placeholder="(b+a)*"
                style={{ fontFamily: 'JetBrains Mono, monospace' }}
              />
              <div 
                className="absolute inset-0 px-4 py-3 text-xl pointer-events-none flex items-center"
                style={{ fontFamily: 'JetBrains Mono, monospace', color: regex2 ? 'transparent' : '#6b7280' }}
              >
                {regex2 && formatRegexDisplay(regex2)}
              </div>
            </div>
          </div>
          
          <div className="flex flex-wrap gap-2 mb-4">
            {['a', 'b', 'c', 'd', '+', '*', '(', ')'].map(symbol => (
              <button
                key={symbol}
                onClick={() => setRegex2(prev => prev + symbol)}
                className="px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg font-mono transition-all hover:scale-105 text-sm"
              >
                {symbol === '*' ? <span><sup>*</sup></span> : symbol}
              </button>
            ))}
            <button
              onClick={() => setRegex2('')}
              className="px-3 py-2 bg-red-600/20 hover:bg-red-600/40 rounded-lg transition-all text-sm"
            >
              Clear
            </button>
          </div>
          <div>
            {!validation2.valid ? (
              <div className="text-red-400 text-sm p-2 bg-red-900/20 rounded border border-red-500/30">
                ✗ {validation2.error}
              </div>
            ) : (
              <div className="text-green-400 text-sm p-2 bg-green-900/20 rounded border border-green-500/30">
                ✓ Valid
              </div>
            )}
          </div>
        </div>
      </div>
      
      {/* Check Button */}
      <button
        onClick={handleCheck}
        disabled={!dfa1 || !dfa2 || checking || !validation1.valid || !validation2.valid}
        className="w-full px-6 py-4 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 disabled:from-gray-600 disabled:to-gray-700 rounded-xl font-bold text-lg shadow-lg hover:shadow-purple-500/50 transition-all hover:scale-105 disabled:scale-100 disabled:cursor-not-allowed"
        title={!validation1.valid || !validation2.valid ? 'Fix regex errors before checking' : ''}
      >
        {checking ? (
          <span className="flex items-center justify-center gap-2">
            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Checking Equivalence...
          </span>
        ) : (
          'Check Equivalence'
        )}
      </button>
      
      {/* Result Banner */}
      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`p-6 rounded-xl border-2 ${
              result.equivalent
                ? 'bg-green-900/20 border-green-500'
                : 'bg-red-900/20 border-red-500'
            }`}
          >
            <div className="text-3xl font-bold mb-4">
              {result.equivalent ? '✅ EQUIVALENT' : '❌ NOT EQUIVALENT'}
            </div>
            
            {result.equivalent ? (
              <div>
                <p className="text-lg mb-4">These regular expressions are structurally identical!</p>
                <p className="text-gray-300">Both DFAs accept the same language.</p>
              </div>
            ) : (
              <div>
                <p className="text-lg mb-4">These regular expressions differ!</p>
                {result.counterexample && (
                  <div className="p-4 bg-gray-900/50 rounded-lg">
                    <p className="font-bold mb-2">Counterexample found: "{result.counterexample}"</p>
                    <div className="grid grid-cols-2 gap-4 mt-4">
                      <div className={result.dfa1Accepts ? 'text-green-400' : 'text-red-400'}>
                        DFA 1: {result.dfa1Accepts ? '✅ ACCEPTS' : '❌ REJECTS'}
                      </div>
                      <div className={result.dfa2Accepts ? 'text-green-400' : 'text-red-400'}>
                        DFA 2: {result.dfa2Accepts ? '✅ ACCEPTS' : '❌ REJECTS'}
                      </div>
                    </div>
                    <button
                      onClick={() => setTestString(result.counterexample)}
                      className="mt-4 px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg transition-all"
                    >
                      Test Counterexample
                    </button>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* Dual DFA Visualization */}
      <div className="grid grid-cols-2 gap-6">
        <div className="p-6 bg-gradient-to-br from-blue-900/20 to-gray-900/50 backdrop-blur border border-blue-700/30 rounded-xl">
          <h2 className="text-xl font-bold mb-4 text-blue-400">Minimized DFA 1</h2>
          {dfa1 && (
            <>
              <DFAGraph
                dfa={dfa1}
                activeState={simulation?.state1}
                activeTransition={
                  simulation?.processing && simulation.path1.length > 1
                    ? {
                        from: simulation.path1[simulation.path1.length - 2],
                        to: simulation.state1
                      }
                    : null
                }
                currentString={testString}
                currentCharIndex={simulation?.currentCharIndex}
                height={400}
              />
              <div className="mt-4">
                <h3 className="font-bold mb-2">Transition Table</h3>
                <div className="overflow-auto max-h-60">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-800">
                        <th className="p-2 border border-gray-700">State</th>
                        <th className="p-2 border border-gray-700">Input</th>
                        <th className="p-2 border border-gray-700">Next</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dfa1.states.map(state =>
                        Object.entries(state.transitions).map(([symbol, next], idx) => (
                          <tr key={`${state.id}-${idx}`} className="hover:bg-gray-800/50">
                            <td className="p-2 border border-gray-700 font-mono">{state.id}</td>
                            <td className="p-2 border border-gray-700 font-mono">{symbol}</td>
                            <td className="p-2 border border-gray-700 font-mono">{next.id}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
        
        <div className="p-6 bg-gradient-to-br from-purple-900/20 to-gray-900/50 backdrop-blur border border-purple-700/30 rounded-xl">
          <h2 className="text-xl font-bold mb-4 text-purple-400">Minimized DFA 2</h2>
          {dfa2 && (
            <>
              <DFAGraph
                dfa={dfa2}
                activeState={simulation?.state2}
                activeTransition={
                  simulation?.processing && simulation.path2.length > 1
                    ? {
                        from: simulation.path2[simulation.path2.length - 2],
                        to: simulation.state2
                      }
                    : null
                }
                currentString={testString}
                currentCharIndex={simulation?.currentCharIndex}
                height={400}
              />
              <div className="mt-4">
                <h3 className="font-bold mb-2">Transition Table</h3>
                <div className="overflow-auto max-h-60">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-800">
                        <th className="p-2 border border-gray-700">State</th>
                        <th className="p-2 border border-gray-700">Input</th>
                        <th className="p-2 border border-gray-700">Next</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dfa2.states.map(state =>
                        Object.entries(state.transitions).map(([symbol, next], idx) => (
                          <tr key={`${state.id}-${idx}`} className="hover:bg-gray-800/50">
                            <td className="p-2 border border-gray-700 font-mono">{state.id}</td>
                            <td className="p-2 border border-gray-700 font-mono">{symbol}</td>
                            <td className="p-2 border border-gray-700 font-mono">{next.id}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      
      {/* Dual Simulation Panel */}
      <div className="p-6 bg-gradient-to-br from-gray-800/50 to-gray-900/50 backdrop-blur border border-gray-700 rounded-xl">
        <h2 className="text-2xl font-bold mb-4 text-green-400">Dual Simulation Panel</h2>
        
        <div className="flex gap-4 mb-4">
          <input
            type="text"
            value={testString}
            onChange={(e) => setTestString(e.target.value)}
            className="flex-1 px-4 py-3 bg-gray-900/50 border border-gray-600 rounded-lg text-white font-mono text-lg"
            placeholder={result ? "Enter test string" : "Check equivalence first"}
            disabled={!result}
          />
          <button
            onClick={handleSimulate}
            disabled={!dfa1 || !dfa2 || !testString || isSimulating || !result}
            className="px-8 py-3 bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-500 hover:to-blue-500 disabled:from-gray-600 disabled:to-gray-700 rounded-lg font-bold shadow-lg transition-all hover:scale-105 disabled:scale-100 disabled:cursor-not-allowed"
            title={!result ? 'Check equivalence first' : ''}
          >
            {isSimulating ? 'Simulating...' : 'Simulate Both'}
          </button>
          {simulationHistory && (
            <button
              onClick={replaySimulation}
              disabled={isSimulating}
              className="px-6 py-3 bg-purple-600 hover:bg-purple-500 disabled:bg-gray-600 rounded-lg font-bold shadow-lg transition-all hover:scale-105 disabled:scale-100 flex items-center gap-2"
              title="Replay last simulation"
            >
              <RefreshCw size={20} />
              Replay
            </button>
          )}
        </div>
        
        <div className="mb-4">
          <label className="block text-sm text-gray-400 mb-2">Simulation Speed</label>
          <div className="flex items-center gap-4">
            <Turtle size={20} />
            <input
              type="range"
              min="100"
              max="2000"
              step="100"
              value={simulationSpeed}
              onChange={(e) => setSimulationSpeed(parseInt(e.target.value))}
              className="flex-1"
            />
            <Zap size={20} />
          </div>
        </div>
        
        {simulation && !simulation.processing && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6 p-6 rounded-xl bg-gray-800/50 border border-gray-700"
          >
            <div className="grid grid-cols-2 gap-6">
              <div className={`p-4 rounded-lg ${simulation.accepted1 ? 'bg-green-900/20' : 'bg-red-900/20'}`}>
                <div className="text-xl font-bold mb-2">
                  {simulation.accepted1 ? '✅ DFA 1 ACCEPTED' : '❌ DFA 1 REJECTED'}
                </div>
                <div className="text-sm text-gray-300">
                  Path: {simulation.path1.join(' → ')}
                </div>
              </div>
              <div className={`p-4 rounded-lg ${simulation.accepted2 ? 'bg-green-900/20' : 'bg-red-900/20'}`}>
                <div className="text-xl font-bold mb-2">
                  {simulation.accepted2 ? '✅ DFA 2 ACCEPTED' : '❌ DFA 2 REJECTED'}
                </div>
                <div className="text-sm text-gray-300">
                  Path: {simulation.path2.join(' → ')}
                </div>
              </div>
            </div>
            
            {simulation.accepted1 === simulation.accepted2 && (
              <div className="mt-4 p-4 bg-purple-900/20 rounded-lg border border-purple-500">
                <div className="flex items-center gap-2">
                  <Sparkles className="text-purple-400" />
                  <span className="font-bold">
                    Consistent results confirm {simulation.accepted1 ? 'acceptance' : 'rejection'} for this string!
                  </span>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
