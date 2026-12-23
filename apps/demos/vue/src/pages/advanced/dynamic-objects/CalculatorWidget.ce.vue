<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  calculatorOperatorLabels,
  createCalculatorInitialState,
  formatCalculatorNumber,
  normalizeCalculatorState,
  runCalculatorOperation,
  type CalculatorOperator,
  type CalculatorState,
} from './calculator-state'

const props = defineProps<{
  initialState?: CalculatorState
  onStateChange?: (state: CalculatorState) => void
}>()

const initialState = normalizeCalculatorState(props.initialState)
const displayValue = ref(initialState.displayValue)
const storedValue = ref(initialState.storedValue)
const pendingOperator = ref(initialState.pendingOperator)
const shouldReplaceDisplay = ref(initialState.shouldReplaceDisplay)

watch(
  [displayValue, storedValue, pendingOperator, shouldReplaceDisplay],
  () => props.onStateChange?.({
    displayValue: displayValue.value,
    storedValue: storedValue.value,
    pendingOperator: pendingOperator.value,
    shouldReplaceDisplay: shouldReplaceDisplay.value,
  }),
  { immediate: true },
)

function parseDisplayValue(): number {
  const value = Number(displayValue.value)
  return Number.isFinite(value) ? value : 0
}

function appendDigit(digit: string): void {
  displayValue.value = shouldReplaceDisplay.value
    ? digit
    : displayValue.value === '0'
      ? digit
      : `${displayValue.value}${digit}`
  shouldReplaceDisplay.value = false
}

function appendDecimal(): void {
  if (shouldReplaceDisplay.value) {
    displayValue.value = '0.'
    shouldReplaceDisplay.value = false
  } else if (!displayValue.value.includes('.')) {
    displayValue.value += '.'
  }
}

function chooseOperator(operator: CalculatorOperator): void {
  storedValue.value = pendingOperator.value && storedValue.value !== null
    ? runCalculatorOperation(storedValue.value, parseDisplayValue(), pendingOperator.value)
    : parseDisplayValue()
  pendingOperator.value = operator
  shouldReplaceDisplay.value = true
}

function calculate(): void {
  if (storedValue.value === null || !pendingOperator.value) {
    return
  }
  displayValue.value = formatCalculatorNumber(
    runCalculatorOperation(storedValue.value, parseDisplayValue(), pendingOperator.value),
  )
  storedValue.value = null
  pendingOperator.value = null
  shouldReplaceDisplay.value = true
}

function clear(): void {
  const state = createCalculatorInitialState()
  displayValue.value = state.displayValue
  storedValue.value = state.storedValue
  pendingOperator.value = state.pendingOperator
  shouldReplaceDisplay.value = state.shouldReplaceDisplay
}
</script>

<template>
  <section class="calculator-card" aria-label="Vue calculator">
    <header class="header">
      <h3>Vue Calculator</h3>
      <span class="pending">{{ pendingOperator ? calculatorOperatorLabels[pendingOperator] : '' }}</span>
    </header>
    <output class="display" aria-live="polite">{{ displayValue }}</output>
    <div class="keypad">
      <button type="button" class="accent" aria-label="Clear" @click="clear">C</button>
      <button type="button" class="accent" aria-label="Divide" @click="chooseOperator('divide')">÷</button>
      <button type="button" class="accent" aria-label="Multiply" @click="chooseOperator('multiply')">×</button>
      <button type="button" class="accent" aria-label="Subtract" @click="chooseOperator('subtract')">−</button>
      <button v-for="digit in ['7', '8', '9']" :key="digit" type="button" @click="appendDigit(digit)">{{ digit }}</button>
      <button type="button" class="accent" aria-label="Add" @click="chooseOperator('add')">+</button>
      <button v-for="digit in ['4', '5', '6']" :key="digit" type="button" @click="appendDigit(digit)">{{ digit }}</button>
      <button type="button" class="accent equals" aria-label="Equals" @click="calculate">=</button>
      <button v-for="digit in ['1', '2', '3']" :key="digit" type="button" @click="appendDigit(digit)">{{ digit }}</button>
      <button type="button" class="zero" @click="appendDigit('0')">0</button>
      <button type="button" aria-label="Decimal point" @click="appendDecimal">.</button>
    </div>
  </section>
</template>

<style>
:host { display: block; height: 100%; min-height: 0; box-sizing: border-box; container-type: size; }
.calculator-card { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 48px) minmax(0, 1fr); gap: clamp(4px, 3cqh, 10px); height: 100%; min-height: 0; padding: clamp(6px, 4cqh, 13px); border: 3px solid #0a0a0a; border-radius: 22px; box-sizing: border-box; overflow: hidden; background: linear-gradient(#ffffff, #f1f1ee); color: #0a0a0a; font-family: Inter, system-ui, sans-serif; }
.header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 0; padding: 0 4px; }
h3 { margin: 0; font-size: clamp(12px, 5cqh, 16px); font-weight: 800; line-height: 1.2; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pending { display: grid; flex: none; place-items: center; min-width: 36px; height: clamp(18px, 9cqh, 30px); padding: 0 8px; border: 2.5px solid #0a0a0a; border-radius: 11px; box-sizing: border-box; background: linear-gradient(#72e59c, #4ade80 65%); font-size: clamp(12px, 5cqh, 17px); font-weight: 800; line-height: 1; }
.pending:empty { visibility: hidden; }
.display { display: block; align-content: center; min-width: 0; min-height: 0; padding: 0 16px; border: 3px solid #0a0a0a; border-radius: 18px; box-sizing: border-box; background: linear-gradient(#e9f5ff, #cdebff); font-size: clamp(14px, 8cqh, 26px); font-weight: 800; line-height: 1.2; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.keypad { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); gap: clamp(3px, 2cqh, 7px); min-height: 0; }
button { min-width: 0; min-height: 0; padding: 0; border: 2.5px solid #0a0a0a; border-radius: 13px; box-sizing: border-box; background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: #0a0a0a; cursor: var(--upmade-global-pointer-cursor, pointer); font-family: inherit; font-size: clamp(11px, 5cqh, 16px); font-weight: 700; line-height: 1; transform-origin: 50% 100%; transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1), box-shadow 0.2s; }
button:hover { transform: translateY(-1px); }
button:focus-visible { outline: 2.5px solid #4a7dff; outline-offset: 1px; }
button:active { transform: scale(1.04, 0.9); box-shadow: inset 0 -1px 0 rgba(10, 10, 10, 0.08); transition-duration: 0.06s; }
.accent { background: linear-gradient(#72e59c, #4ade80 65%); }
.equals { grid-row: span 2; font-size: 20px; }
.zero { grid-column: span 2; }
@media (prefers-reduced-motion: reduce) { button { transition: none; } }
</style>