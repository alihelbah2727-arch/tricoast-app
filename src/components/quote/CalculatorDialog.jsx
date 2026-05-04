import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export default function CalculatorDialog({ open, onOpenChange }) {
  const [display, setDisplay] = useState('0');
  const [expression, setExpression] = useState('');
  const [justEvaled, setJustEvaled] = useState(false);

  const handleNumber = (val) => {
    if (justEvaled) {
      setDisplay(val);
      setExpression(val);
      setJustEvaled(false);
    } else {
      const newDisplay = display === '0' ? val : display + val;
      setDisplay(newDisplay);
      setExpression(prev => prev + val);
    }
  };

  const handleOperator = (op) => {
    setJustEvaled(false);
    setExpression(prev => {
      const trimmed = prev.replace(/[+\-*/]$/, '');
      return trimmed + op;
    });
    setDisplay(op);
  };

  const handleDecimal = () => {
    if (justEvaled) {
      setDisplay('0.');
      setExpression('0.');
      setJustEvaled(false);
      return;
    }
    // Find last number segment
    const parts = expression.split(/[+\-*/]/);
    const last = parts[parts.length - 1];
    if (!last.includes('.')) {
      const newDisplay = display.includes('.') ? display : display + '.';
      setDisplay(newDisplay);
      setExpression(prev => prev + '.');
    }
  };

  const handleEquals = () => {
    try {
      const result = Function('"use strict"; return (' + expression + ')')();
      const rounded = parseFloat(result.toFixed(10)).toString();
      setDisplay(rounded);
      setExpression(rounded);
      setJustEvaled(true);
    } catch {
      setDisplay('Error');
      setExpression('');
    }
  };

  const handleClear = () => {
    setDisplay('0');
    setExpression('');
    setJustEvaled(false);
  };

  const handleBackspace = () => {
    if (justEvaled) return;
    const newExp = expression.slice(0, -1);
    setExpression(newExp);
    setDisplay(newExp === '' ? '0' : newExp.slice(newExp.search(/[^0-9.]*$/) || 0) || '0');
  };

  const handlePercent = () => {
    try {
      const result = Function('"use strict"; return (' + expression + ')')();
      const pct = parseFloat((result / 100).toFixed(10)).toString();
      setDisplay(pct);
      setExpression(pct);
      setJustEvaled(true);
    } catch {}
  };

  const buttons = [
    ['C', '±', '%', '÷'],
    ['7', '8', '9', '×'],
    ['4', '5', '6', '−'],
    ['1', '2', '3', '+'],
    ['0', '.', '⌫', '='],
  ];

  const handleBtn = (btn) => {
    if (btn >= '0' && btn <= '9') handleNumber(btn);
    else if (btn === '.') handleDecimal();
    else if (btn === '+') handleOperator('+');
    else if (btn === '−') handleOperator('-');
    else if (btn === '×') handleOperator('*');
    else if (btn === '÷') handleOperator('/');
    else if (btn === '=') handleEquals();
    else if (btn === 'C') handleClear();
    else if (btn === '⌫') handleBackspace();
    else if (btn === '%') handlePercent();
    else if (btn === '±') {
      const negated = (parseFloat(display) * -1).toString();
      setDisplay(negated);
      setExpression(negated);
    }
  };

  const isOperator = (btn) => ['÷', '×', '−', '+', '='].includes(btn);
  const isUtility = (btn) => ['C', '±', '%'].includes(btn);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xs p-0 overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Calculator</DialogTitle>
        </DialogHeader>

        {/* Display */}
        <div className="bg-secondary px-5 pt-8 pb-4">
          <div className="text-xs text-secondary-foreground/50 h-4 text-right truncate">{expression || ' '}</div>
          <div className="text-4xl font-light text-secondary-foreground text-right truncate mt-1">{display}</div>
        </div>

        {/* Buttons */}
        <div className="grid grid-cols-4 gap-px bg-border p-px">
          {buttons.flat().map((btn, i) => (
            <button
              key={i}
              onClick={() => handleBtn(btn)}
              className={`
                py-5 text-lg font-medium transition-opacity active:opacity-60
                ${isOperator(btn) ? 'bg-primary text-primary-foreground' : ''}
                ${isUtility(btn) ? 'bg-muted text-muted-foreground' : ''}
                ${!isOperator(btn) && !isUtility(btn) ? 'bg-card text-foreground hover:bg-muted/50' : ''}
                ${btn === '0' ? 'col-span-1' : ''}
              `}
            >
              {btn}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}