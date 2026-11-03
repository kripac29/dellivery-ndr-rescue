import { storage } from '../data/storage.js';
import { messageTemplates } from './messageTemplates.js';
import { STATES, KEYWORDS, isValidName, isValidPhone, isValidAddress, validateQuantity } from './stateMachine.js';
import { googleSheetsService } from '../services/googleSheets.js';

/**
 * Chatbot Flow Engine
 * Manages the conversation state machine, executes transitions, validates inputs,
 * and guarantees that orders are created ONLY upon explicit user confirmation.
 */
class ChatbotFlowEngine {
  /**
   * Processes an incoming message for a given session / user
   * @param {string} sessionId Unique identifier for the user (e.g., phone number or session token)
   * @param {string} incomingText The message sent by the user
   * @param {Object} [metadata] Optional sender metadata (e.g. customer name from WhatsApp profile)
   * @returns {Promise<{ reply: string, state: string, orderId?: string, action?: string }>}
   */
  async processMessage(sessionId, incomingText, metadata = {}) {
    if (!sessionId) {
      throw new Error('A valid sessionId is required.');
    }

    const text = String(incomingText || '').trim();
    const session = storage.getSession(sessionId);

    // Record incoming message in session history (capped to latest 50 messages)
    session.history = session.history || [];
    session.history.push({
      sender: 'user',
      text,
      timestamp: new Date().toISOString()
    });
    if (session.history.length > 50) {
      session.history = session.history.slice(-50);
    }

    // Check for Global Commands (RESTART, MENU, STATUS <ID>, CANCEL)
    const lower = text.toLowerCase();

    // 1. Global Reset / Menu
    if (KEYWORDS.RESTART.includes(lower)) {
      session.state = STATES.GREETING;
      session.draftOrder = {};
      storage.saveSession(sessionId, session);

      const reply = messageTemplates.greeting();
      this.recordBotReply(session, reply);
      return { reply, state: STATES.GREETING, action: 'RESET' };
    }

    // 2. Global Direct Status Check: e.g. "STATUS WA-1234" or "track WA-1234" or bare "WA-1234"
    const orderIdMatch = text.match(/\b(WA-\d{4,6})\b/i);
    if (orderIdMatch || (lower.startsWith('status ') || lower.startsWith('track '))) {
      const targetId = orderIdMatch ? orderIdMatch[1] : text.replace(/^(status|track)\s*/i, '').trim();
      const order = storage.getOrderById(targetId);

      const reply = order
        ? messageTemplates.orderStatus(order)
        : messageTemplates.orderNotFound(targetId);

      this.recordBotReply(session, reply);
      return { reply, state: session.state, action: 'STATUS_CHECK' };
    }

    // 3. Global Cancel when in middle of an order (except confirmation state which handles 1/2)
    if (KEYWORDS.CANCEL.includes(lower) && session.state !== STATES.GREETING && session.state !== STATES.ORDER_PLACED && session.state !== STATES.AWAITING_CONFIRMATION) {
      session.state = STATES.GREETING;
      session.draftOrder = {};
      storage.saveSession(sessionId, session);

      const reply = messageTemplates.orderCancelled();
      this.recordBotReply(session, reply);
      return { reply, state: STATES.GREETING, action: 'ORDER_CANCELLED' };
    }

    // Process State Machine transitions
    let response;
    switch (session.state) {
      case STATES.GREETING:
        response = await this.handleGreetingState(session, text, lower);
        break;

      case STATES.AWAITING_PRODUCT:
        response = await this.handleProductSelection(session, text);
        break;

      case STATES.AWAITING_QUANTITY:
        response = await this.handleQuantityInput(session, text);
        break;

      case STATES.AWAITING_NAME:
        response = await this.handleNameInput(session, text);
        break;

      case STATES.AWAITING_PHONE:
        response = await this.handlePhoneInput(session, text);
        break;

      case STATES.AWAITING_ADDRESS:
        response = await this.handleAddressInput(session, text);
        break;

      case STATES.AWAITING_CONFIRMATION:
        response = await this.handleConfirmation(session, text, lower);
        break;

      case STATES.AWAITING_STATUS_ID:
        response = await this.handleStatusIdInput(session, text);
        break;

      case STATES.ORDER_PLACED:
      default:
        // Already placed or unexpected: offer main menu
        session.state = STATES.GREETING;
        response = {
          reply: messageTemplates.greeting(),
          state: STATES.GREETING
        };
        break;
    }

    // Save updated session state
    storage.saveSession(sessionId, session);

    // Record bot reply in history
    this.recordBotReply(session, response.reply);

    return response;
  }

  // --- State Handler Methods ---

  async handleGreetingState(session, text, lower) {
    // 1: View Catalog
    if (KEYWORDS.CATALOG.includes(lower) || lower === '1') {
      session.state = STATES.AWAITING_PRODUCT;
      const products = storage.getProducts();
      return {
        reply: messageTemplates.catalog(products),
        state: STATES.AWAITING_PRODUCT,
        action: 'SHOW_CATALOG'
      };
    }

    // 2: Check Status
    if (KEYWORDS.STATUS.includes(lower) || lower === '2') {
      session.state = STATES.AWAITING_STATUS_ID;
      return {
        reply: `🔍 *Order Status Lookup*\nPlease reply with your *Order ID* (for example: *WA-1234*):`,
        state: STATES.AWAITING_STATUS_ID,
        action: 'PROMPT_STATUS_ID'
      };
    }

    // 3: Support
    if (KEYWORDS.SUPPORT.includes(lower) || lower === '3') {
      return {
        reply: messageTemplates.supportInfo(),
        state: STATES.GREETING,
        action: 'SHOW_SUPPORT'
      };
    }

    // Also check if user typed a valid product number directly
    const productByNum = storage.getProductByNumber(text);
    if (productByNum) {
      return this.selectProduct(session, productByNum);
    }

    // Default fallback in greeting state
    return {
      reply: messageTemplates.invalidInput(STATES.GREETING),
      state: STATES.GREETING
    };
  }

  async handleProductSelection(session, text) {
    const products = storage.getProducts();

    // Check by product number or ID
    let selected = storage.getProductByNumber(text);
    if (!selected) {
      selected = storage.getProductById(text);
    }

    // If not found by number or id, check if matches name partially
    if (!selected && text.length >= 3) {
      const lowerText = text.toLowerCase();
      selected = products.find(p => p.name.toLowerCase().includes(lowerText));
    }

    if (!selected) {
      return {
        reply: messageTemplates.invalidInput(STATES.AWAITING_PRODUCT, `Item "*${text}*" not recognized.\nPlease reply with a product number between 1 and ${products.length}.`),
        state: STATES.AWAITING_PRODUCT
      };
    }

    return this.selectProduct(session, selected);
  }

  selectProduct(session, product) {
    if (product.stock <= 0) {
      return {
        reply: `❌ *${product.name}* is currently *out of stock*.\nPlease select another item from the catalog:`,
        state: STATES.AWAITING_PRODUCT
      };
    }

    session.state = STATES.AWAITING_QUANTITY;
    session.draftOrder = {
      product: {
        id: product.id,
        name: product.name,
        price: product.price,
        stock: product.stock,
        currency: product.currency || 'USD'
      },
      customer: {}
    };

    return {
      reply: messageTemplates.productSelected(product),
      state: STATES.AWAITING_QUANTITY,
      action: 'PRODUCT_SELECTED'
    };
  }

  async handleQuantityInput(session, text) {
    const product = session.draftOrder?.product;
    if (!product) {
      // Recovery fallback
      session.state = STATES.GREETING;
      return {
        reply: messageTemplates.invalidInput(STATES.GREETING, 'Your session expired. Starting fresh:'),
        state: STATES.GREETING
      };
    }

    const validation = validateQuantity(text, product.stock);
    if (!validation.valid) {
      return {
        reply: messageTemplates.invalidInput(STATES.AWAITING_QUANTITY, validation.error),
        state: STATES.AWAITING_QUANTITY
      };
    }

    session.draftOrder.quantity = validation.quantity;
    session.state = STATES.AWAITING_NAME;

    return {
      reply: messageTemplates.promptName(product, validation.quantity),
      state: STATES.AWAITING_NAME,
      action: 'QUANTITY_ACCEPTED'
    };
  }

  async handleNameInput(session, text) {
    if (!isValidName(text)) {
      return {
        reply: messageTemplates.invalidInput(STATES.AWAITING_NAME, 'Please enter a valid full name (minimum 2 characters, no numbers only).'),
        state: STATES.AWAITING_NAME
      };
    }

    session.draftOrder.customer = session.draftOrder.customer || {};
    session.draftOrder.customer.name = text.trim();
    session.state = STATES.AWAITING_PHONE;

    return {
      reply: messageTemplates.promptPhone(session.draftOrder.customer.name),
      state: STATES.AWAITING_PHONE,
      action: 'NAME_ACCEPTED'
    };
  }

  async handlePhoneInput(session, text) {
    if (!isValidPhone(text)) {
      return {
        reply: messageTemplates.invalidInput(STATES.AWAITING_PHONE, 'Please enter a valid phone number with at least 7 digits (e.g., +1234567890).'),
        state: STATES.AWAITING_PHONE
      };
    }

    session.draftOrder.customer.phone = text.trim();
    session.state = STATES.AWAITING_ADDRESS;

    return {
      reply: messageTemplates.promptAddress(),
      state: STATES.AWAITING_ADDRESS,
      action: 'PHONE_ACCEPTED'
    };
  }

  async handleAddressInput(session, text) {
    if (!isValidAddress(text)) {
      return {
        reply: messageTemplates.invalidInput(STATES.AWAITING_ADDRESS, 'Please enter a complete address (at least 5 characters).'),
        state: STATES.AWAITING_ADDRESS
      };
    }

    session.draftOrder.customer.address = text.trim();
    session.state = STATES.AWAITING_CONFIRMATION;

    // Show order summary and prompt for explicit confirmation
    return {
      reply: messageTemplates.orderSummary(session.draftOrder),
      state: STATES.AWAITING_CONFIRMATION,
      action: 'AWAITING_CONFIRMATION'
    };
  }

  async handleConfirmation(session, text, lower) {
    // 1. Explicit Confirmation
    if (KEYWORDS.CONFIRM.includes(lower) || lower === '1') {
      const draft = session.draftOrder;

      // Defensive check: ensure all required order details exist
      if (!draft || !draft.product || !draft.quantity || !draft.customer?.name || !draft.customer?.phone || !draft.customer?.address) {
        session.state = STATES.GREETING;
        session.draftOrder = {};
        return {
          reply: `⚠️ Order information was incomplete. Let's start fresh:\n\n${messageTemplates.greeting()}`,
          state: STATES.GREETING
        };
      }

      // Generate Idempotency Key to prevent duplicate order creation on retry
      const idempotencyKey = `idemp_${session.sessionId}_${draft.product.id}_${draft.quantity}_${draft.customer.phone}`;

      // Create order with duplicate prevention and catch out-of-stock race condition
      let orderResult;
      try {
        orderResult = storage.createOrder({
          productId: draft.product.id,
          quantity: draft.quantity,
          customer: draft.customer
        }, idempotencyKey);
      } catch (err) {
        // Fallback gracefully if stock was exhausted before confirmation
        session.state = STATES.AWAITING_PRODUCT;
        session.draftOrder = { customer: draft.customer };
        const products = storage.getProducts();
        const fallbackReply = [
          `⚠️ *Inventory Notice:* ${err.message}`,
          `We apologize, but this item could not be completed. Please select another item from our catalog:`,
          ``,
          messageTemplates.catalog(products)
        ].join('\n');

        return {
          reply: fallbackReply,
          state: STATES.AWAITING_PRODUCT,
          action: 'OUT_OF_STOCK_FALLBACK'
        };
      }

      const { order, isDuplicate } = orderResult;

      // Attempt optional Google Sheets export
      let sheetsExported = false;
      if (!isDuplicate) {
        const sheetsResult = await googleSheetsService.appendOrder(order);
        sheetsExported = sheetsResult.success;
      }

      // Update session state
      session.state = STATES.ORDER_PLACED;
      session.lastConfirmedOrderId = order.id;
      session.draftOrder = {}; // Clear draft

      const reply = messageTemplates.orderConfirmed(order, sheetsExported);

      return {
        reply,
        state: STATES.ORDER_PLACED,
        orderId: order.id,
        isDuplicate,
        action: 'ORDER_CONFIRMED'
      };
    }

    // 2. Cancellation
    if (KEYWORDS.CANCEL.includes(lower) || lower === '2') {
      session.state = STATES.GREETING;
      session.draftOrder = {};

      return {
        reply: messageTemplates.orderCancelled(),
        state: STATES.GREETING,
        action: 'ORDER_CANCELLED'
      };
    }

    // 3. Invalid confirmation response
    return {
      reply: messageTemplates.invalidInput(STATES.AWAITING_CONFIRMATION),
      state: STATES.AWAITING_CONFIRMATION
    };
  }

  async handleStatusIdInput(session, text) {
    const cleanId = text.trim();
    const order = storage.getOrderById(cleanId);

    // Reset state to GREETING after lookup
    session.state = STATES.GREETING;

    if (order) {
      return {
        reply: messageTemplates.orderStatus(order),
        state: STATES.GREETING,
        orderId: order.id,
        action: 'STATUS_FOUND'
      };
    }

    return {
      reply: messageTemplates.orderNotFound(cleanId),
      state: STATES.GREETING,
      action: 'STATUS_NOT_FOUND'
    };
  }

  recordBotReply(session, replyText) {
    session.history = session.history || [];
    session.history.push({
      sender: 'bot',
      text: replyText,
      timestamp: new Date().toISOString()
    });
    if (session.history.length > 50) {
      session.history = session.history.slice(-50);
    }
  }
}

export const flowEngine = new ChatbotFlowEngine();
