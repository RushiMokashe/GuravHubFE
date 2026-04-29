import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useVoiceAssistant, speak } from './useVoiceAssistant';
import { parseIntent } from './intents';
import { executeIntent } from './executor';
import { FLOWS, CANCEL_WORDS, REPEAT_WORDS } from './flows';
import { classifyWithGemini, isGeminiConfigured } from './geminiClient';
import { getProducts, getCategories, invalidateCatalog } from '../utils/catalogCache';
import { formatActivitiesForPrompt } from '../utils/recentActivity';
import { buildAppStatsContext } from '../utils/appStats';
import './voiceAssistant.css';

const EXAMPLE_COMMANDS = [
  '“Create new product” (multi-turn)',
  '“Create new customer” (multi-turn)',
  '“New category” (multi-turn)',
  '“Add Kashmiri Turmeric to bill”',
  '“Go to dashboard” / “Sales terminal”',
  '“Search for ganesh”',
  '“Save bill” / “Discard bill”',
  '“Help”'
];

export default function VoiceAssistant({ onLogout }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [thinking, setThinking] = useState(false);

  // Chat history — array of { role: 'user'|'assistant', text, ok? }
  const [messages, setMessages] = useState([]);
  const [textInput, setTextInput] = useState('');
  const messagesEndRef = useRef(null);

  const appendMessage = (msg) => {
    setMessages((prev) => [...prev, { ...msg, id: Date.now() + Math.random() }]);
  };

  // Dialogue (active flow) state
  const [activeFlow, setActiveFlow] = useState(null); // flow object
  const [stepIndex, setStepIndex] = useState(0);
  const [slots, setSlots] = useState({});
  const [flowCtx, setFlowCtx] = useState({});
  const [currentPrompt, setCurrentPrompt] = useState('');
  const [flowError, setFlowError] = useState('');

  const productsLoadedRef = useRef(false);
  const autoListenRef = useRef(false); // when true, hook restarts listening after each final
  const wrapperRef = useRef(null);     // root <div>, used for click-outside detection
  const pendingPromptRef = useRef(null);

  // Keep chat scrolled to the bottom when new messages arrive
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages]);

  // Collapse the panel when the user clicks anywhere else on the page,
  // but don't interrupt an active flow or active listening.
  useEffect(() => {
    function handleClickOutside(e) {
      if (!expanded) return;
      if (wrapperRef.current && wrapperRef.current.contains(e.target)) return;
      if (activeFlow) return;
      if (autoListenRef.current) return;
      setExpanded(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [expanded, activeFlow]);

  // Load products + categories on mount, and refresh whenever the catalog
  // cache is invalidated (a create/update/delete from anywhere in the app).
  useEffect(() => {
    const refresh = () => {
      getProducts().then(setProducts);
      getCategories().then(setCategories);
    };
    if (!productsLoadedRef.current) {
      productsLoadedRef.current = true;
      refresh();
    }
    window.addEventListener('catalogChanged', refresh);
    window.addEventListener('voiceActivityChanged', refresh);
    return () => {
      window.removeEventListener('catalogChanged', refresh);
      window.removeEventListener('voiceActivityChanged', refresh);
    };
  }, []);

  // Ask a prompt: speak it, show it in the panel + chat, then auto-listen.
  const askPrompt = useCallback((text) => {
    setCurrentPrompt(text);
    pendingPromptRef.current = text;
    setExpanded(true);
    autoListenRef.current = true;
    appendMessage({ role: 'assistant', text, ok: true });
    // Let TTS start first, give it ~700ms before opening the mic
    speak(text);
    setTimeout(() => {
      if (autoListenRef.current) {
        recognitionStartRef.current && recognitionStartRef.current();
      }
    }, 900);
  }, []);

  const endFlow = useCallback(() => {
    setActiveFlow(null);
    setStepIndex(0);
    setSlots({});
    setFlowCtx({});
    setCurrentPrompt('');
    setFlowError('');
    autoListenRef.current = false;
  }, []);

  const startFlow = useCallback(async (flowId) => {
    const flow = FLOWS[flowId];
    if (!flow) return { ok: false, message: `Unknown flow: ${flowId}` };
    setActiveFlow(flow);
    setStepIndex(0);
    setSlots({});
    setFlowError('');
    const ctx = {};
    try {
      if (flow.init) await flow.init(ctx);
    } catch {
      // ignore init errors — step prompts will show any issue
    }
    setFlowCtx(ctx);
    const firstPrompt =
      typeof flow.steps[0].prompt === 'function'
        ? flow.steps[0].prompt({}, ctx)
        : flow.steps[0].prompt;
    askPrompt(firstPrompt);
    return { ok: true, message: `Starting ${flow.label}.` };
  }, [askPrompt]);

  // Advance the flow with a user utterance
  const advanceFlow = useCallback(
    async (utterance) => {
      if (!activeFlow) return;
      const step = activeFlow.steps[stepIndex];

      // Cancel words exit the flow immediately
      if (CANCEL_WORDS.test(utterance)) {
        speak('Cancelled.');
        setLastResult({ ok: false, message: `${activeFlow.label} cancelled.` });
        endFlow();
        return;
      }

      // Repeat words re-ask the current prompt
      if (REPEAT_WORDS.test(utterance)) {
        askPrompt(pendingPromptRef.current || 'Please answer the previous question.');
        return;
      }

      // Parse + validate the answer
      let value = utterance;
      if (step.parse) {
        value = step.parse(utterance, flowCtx);
      }
      const isEmpty = value == null || value === '';
      if (isEmpty && !step.optional) {
        const errMsg =
          typeof step.errorMsg === 'function'
            ? step.errorMsg(flowCtx)
            : step.errorMsg || `Please answer: ${pendingPromptRef.current}`;
        setFlowError(errMsg);
        askPrompt(errMsg);
        return;
      }
      if (step.validate && !step.validate(value, flowCtx)) {
        const errMsg =
          typeof step.errorMsg === 'function'
            ? step.errorMsg(flowCtx)
            : step.errorMsg || `That answer wasn't valid. Please try again.`;
        setFlowError(errMsg);
        askPrompt(errMsg);
        return;
      }

      setFlowError('');
      const nextSlots = { ...slots, [step.slot]: value };
      setSlots(nextSlots);

      const nextIndex = stepIndex + 1;
      if (nextIndex < activeFlow.steps.length) {
        setStepIndex(nextIndex);
        const nextStep = activeFlow.steps[nextIndex];
        const prompt =
          typeof nextStep.prompt === 'function'
            ? nextStep.prompt(nextSlots, flowCtx)
            : nextStep.prompt;
        askPrompt(prompt);
      } else {
        // Flow complete — run onComplete (may do API call)
        autoListenRef.current = false;
        try {
          const result = await activeFlow.complete(nextSlots, flowCtx);
          speak(result.message || 'Done.');
          setLastResult({ ok: true, message: result.message });
          if (result.navigate) navigate(result.navigate);
        } catch (err) {
          const msg = `Failed: ${err.message}`;
          speak('Something went wrong.');
          setLastResult({ ok: false, message: msg });
        } finally {
          endFlow();
        }
      }
    },
    [activeFlow, stepIndex, slots, flowCtx, askPrompt, endFlow, navigate]
  );

  const runIntent = useCallback(
    async (intent) => {
      // Map OPEN_ADD_* to multi-turn flows (rule-based)
      if (
        intent.action === 'OPEN_ADD_PRODUCT' ||
        intent.action === 'OPEN_ADD_CUSTOMER' ||
        intent.action === 'OPEN_ADD_CATEGORY'
      ) {
        const flowId = intent.action.replace('OPEN_ADD_', 'CREATE_');
        return await startFlow(flowId);
      }
      const result = await executeIntent(intent, {
        navigate,
        products,
        categories,
        logout: onLogout
      });
      // If the executor suggested we fall back to a conversational flow
      // (e.g. one-shot create was missing fields), start that flow.
      if (result && result.fallbackAction === 'OPEN_ADD_PRODUCT') {
        await startFlow('CREATE_PRODUCT');
      } else if (result && result.fallbackAction === 'OPEN_ADD_CUSTOMER') {
        await startFlow('CREATE_CUSTOMER');
      } else if (result && result.fallbackAction === 'OPEN_ADD_CATEGORY') {
        await startFlow('CREATE_CATEGORY');
      }
      return result;
    },
    [navigate, products, categories, onLogout, startFlow]
  );

  // Handle utterances — route through active flow OR the normal intent pipeline
  const handleFinal = useCallback(
    async (text, source = 'voice') => {
      // Always log the user's message in the chat
      appendMessage({ role: 'user', text, source });

      if (activeFlow) {
        advanceFlow(text);
        return;
      }
      const intent = parseIntent(text, { products });

      // If regex understood it, run it directly — fast path, no network call
      if (intent.action !== 'UNKNOWN') {
        const result = await runIntent(intent);
        setLastResult(result);
        if (result && result.message) {
          appendMessage({ role: 'assistant', text: result.message, ok: result.ok });
        }
        return;
      }

      // Regex couldn't classify — fall back to Gemini
      if (isGeminiConfigured) {
        setThinking(true);
        setLastResult({ ok: true, message: 'Thinking...' });
        console.log('[voice] falling back to Gemini for:', text);
        try {
          // Force a fresh fetch so newly-created products/categories are visible
          invalidateCatalog();
          const [freshProducts, freshCategories, appStats] = await Promise.all([
            getProducts(),
            getCategories(),
            buildAppStatsContext()
          ]);
          setProducts(freshProducts);
          setCategories(freshCategories);
          const recentActivity = formatActivitiesForPrompt(10);
          // Pass last few chat turns so Gemini understands follow-ups
          const history = messages.slice(-8).map((m) => ({
            role: m.role,
            text: m.text
          }));
          const llmIntent = await classifyWithGemini(text, {
            products: freshProducts,
            categories: freshCategories,
            recentActivity,
            appStats,
            history
          });
          console.log('[voice] Gemini returned:', llmIntent);
          if (llmIntent && llmIntent.action && llmIntent.action !== 'UNKNOWN') {
            const result = await runIntent(llmIntent);
            setLastResult(result);
            if (result && result.message) {
              appendMessage({ role: 'assistant', text: result.message, ok: result.ok });
            }
          } else {
            const msg = `Sorry, I didn't understand: "${text}".`;
            speak("Sorry, I didn't understand.");
            setLastResult({ ok: false, message: msg });
            appendMessage({ role: 'assistant', text: msg, ok: false });
          }
        } catch (err) {
          console.error('[voice] Gemini error:', err);
          const msg = `Error: ${err.message}`;
          setLastResult({ ok: false, message: msg });
          appendMessage({ role: 'assistant', text: msg, ok: false });
        } finally {
          setThinking(false);
        }
        return;
      }

      // No Gemini configured — regex-only
      const fallback = await executeIntent(intent, { navigate, products, categories, logout: onLogout });
      setLastResult(fallback);
      if (fallback && fallback.message) {
        appendMessage({ role: 'assistant', text: fallback.message, ok: fallback.ok });
      }
    },
    [activeFlow, advanceFlow, products, categories, navigate, onLogout, runIntent]
  );

  // Submit the typed text exactly like a voice utterance
  const handleTextSubmit = (e) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput('');
    setExpanded(true);
    handleFinal(trimmed, 'text');
  };

  const { start, stop, listening, interim, error, supported } = useVoiceAssistant({
    onFinal: handleFinal
  });

  // Expose the start fn via a ref so askPrompt can call it after speaking
  const recognitionStartRef = useRef(null);
  useEffect(() => {
    recognitionStartRef.current = start;
  }, [start]);

  // If auto-listen is on and recognition stopped (e.g. silence timeout), restart
  useEffect(() => {
    if (!listening && autoListenRef.current && activeFlow) {
      const t = setTimeout(() => {
        if (autoListenRef.current && !listening) start();
      }, 300);
      return () => clearTimeout(t);
    }
  }, [listening, activeFlow, start]);

  const handleMicClick = () => {
    if (!supported) {
      setExpanded(true);
      return;
    }
    if (activeFlow) {
      // Tap mic while a flow is running = cancel
      speak('Cancelled.');
      setLastResult({ ok: false, message: `${activeFlow.label} cancelled.` });
      endFlow();
      stop();
      return;
    }
    if (listening) {
      stop();
    } else {
      setLastResult(null);
      setExpanded(true);
      start();
    }
  };

  const statusText = !supported
    ? 'Voice not supported in this browser. Try Chrome or Edge.'
    : error === 'not-allowed'
      ? 'Microphone permission denied. Enable it in browser settings.'
      : thinking
        ? '🧠 Thinking...'
        : error === 'no-speech' && !activeFlow
          ? "Didn't hear anything — tap the mic and try again."
          : error && !activeFlow
            ? `Error: ${error}`
            : activeFlow
              ? listening
                ? interim || 'Listening for your answer...'
                : currentPrompt || 'Processing...'
              : listening
                ? interim || 'Listening...'
                : 'Tap the mic and speak a command.';

  return (
    <div ref={wrapperRef} className={`voiceAssistant ${expanded ? 'expanded' : ''}`}>
      {expanded && (
        <div className="voicePanel">
          <div className="voicePanelHeader">
            <strong>{activeFlow ? activeFlow.label : 'Voice Assistant'}</strong>
            <button
              type="button"
              className="voicePanelClose"
              onClick={() => {
                if (activeFlow) {
                  speak('Cancelled.');
                  endFlow();
                  stop();
                }
                setExpanded(false);
              }}
              aria-label="Close voice panel"
            >
              ✕
            </button>
          </div>

          {activeFlow && (
            <div className="voiceFlowStep">
              Step {stepIndex + 1} of {activeFlow.steps.length}
              <span className="voiceFlowDots">
                {activeFlow.steps.map((_, i) => (
                  <span
                    key={i}
                    className={`voiceFlowDot ${i < stepIndex ? 'done' : i === stepIndex ? 'active' : ''}`}
                  />
                ))}
              </span>
            </div>
          )}

          <div className={`voiceStatus ${listening ? 'listening' : ''} ${error && !activeFlow ? 'error' : ''}`}>
            {statusText}
          </div>

          {/* Chat thread — empty state shows example commands */}
          <div className="voiceChat">
            {messages.length === 0 ? (
              <div className="voiceChatEmpty">
                <div className="voiceHelpTitle">Try saying or typing:</div>
                <ul>
                  {EXAMPLE_COMMANDS.map((cmd) => (
                    <li key={cmd}>{cmd}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <>
                {messages.map((m) => (
                  <div key={m.id} className={`voiceChatMsg ${m.role} ${m.ok === false ? 'warn' : ''}`}>
                    <div className="voiceChatBubble">{m.text}</div>
                  </div>
                ))}
                {thinking && (
                  <div className="voiceChatMsg assistant">
                    <div className="voiceChatBubble thinking">🧠 Thinking...</div>
                  </div>
                )}
              </>
            )}
            <div ref={messagesEndRef} />
          </div>

          {flowError && (
            <div className="voiceResult warn">⚠ {flowError}</div>
          )}

          {activeFlow && (
            <div className="voiceFlowHint">Say "cancel" to exit • "repeat" to hear again</div>
          )}

          {/* Text input — type a question or command */}
          <form className="voiceTextForm" onSubmit={handleTextSubmit}>
            <input
              type="text"
              className="voiceTextInput"
              placeholder={activeFlow ? `Type your answer...` : `Type a command or question...`}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              autoComplete="off"
            />
            <button
              type="submit"
              className="voiceTextSend"
              disabled={!textInput.trim() || thinking}
              aria-label="Send"
              title="Send"
            >
              ➤
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        className={`voiceMicBtn ${listening ? 'listening' : ''} ${!supported ? 'unsupported' : ''} ${activeFlow ? 'inFlow' : ''}`}
        onClick={handleMicClick}
        aria-label={listening ? 'Stop listening' : 'Start voice command'}
        title={activeFlow ? 'In progress — tap to cancel' : listening ? 'Listening... tap to stop' : 'Voice assistant'}
      >
        {listening ? '🎙️' : '🎤'}
        {listening && <span className="voicePulse" />}
      </button>
    </div>
  );
}
