/**
 * WhatsApp formatted message templates
 * Uses WhatsApp Markdown: *bold*, _italics_, `code`
 */

export const messageTemplates = {
  // 1. Welcome greeting & Main Menu
  greeting: () => {
    return [
      `👋 *Welcome to WA.Shop!*`,
      `Your smart automated shopping assistant on WhatsApp.`,
      ``,
      `How can I help you today?`,
      `1️⃣ *View Product Catalog* (Reply *1* or *CATALOG*)`,
      `2️⃣ *Check Order Status* (Reply *2* or *STATUS <orderId>*)`,
      `3️⃣ *Talk to Support* (Reply *3*)`,
      ``,
      `_💡 Tip: Type *RESTART* at any time to return to this main menu._`
    ].join('\n');
  },

  // 2. Product Catalog Display
  catalog: (products) => {
    const list = products.map((p) => {
      const stockBadge = p.stock > 0 ? `In Stock: ${p.stock}` : `❌ *OUT OF STOCK*`;
      return [
        `*${p.number}. ${p.name}*`,
        `   💵 Price: *$${p.price.toFixed(2)}* | 📦 ${stockBadge}`,
        `   📝 _${p.description}_`,
        `   👉 To order, reply with *${p.number}*`
      ].join('\n');
    }).join('\n\n');

    return [
      `🛍️ *WA.Shop Product Catalog*`,
      `Here are our available premium items:`,
      ``,
      list,
      ``,
      `_Reply with the product number (e.g. *1*) to begin an order, or reply *MENU* to go back._`
    ].join('\n');
  },

  // 3. Product Selected -> Prompt for Quantity
  productSelected: (product) => {
    return [
      `✅ You selected: *${product.name}*`,
      `💵 Price: *$${product.price.toFixed(2)}*`,
      `📦 In Stock: *${product.stock} units*`,
      ``,
      `🔢 *How many would you like to order?*`,
      `_(Reply with a number between 1 and ${product.stock}, or reply *CANCEL* to stop)_`
    ].join('\n');
  },

  // 4. Quantity Validated -> Prompt for Customer Name
  promptName: (product, quantity) => {
    const total = (product.price * quantity).toFixed(2);
    return [
      `Great! *${quantity}x ${product.name}* ($${total}) added to your cart.`,
      ``,
      `👤 *Please enter your Full Name* to continue:`
    ].join('\n');
  },

  // 5. Name Received -> Prompt for Phone Number
  promptPhone: (name) => {
    return [
      `Thanks, *${name}*!`,
      ``,
      `📱 *Please enter your Mobile / WhatsApp Phone Number*:`,
      `_(e.g., +1234567890 or 9876543210)_`
    ].join('\n');
  },

  // 6. Phone Received -> Prompt for Delivery Address
  promptAddress: () => {
    return [
      `📍 *Please provide your complete Delivery Address*:`,
      `_(Street address, City, Postal Code)_`
    ].join('\n');
  },

  // 7. Order Summary & Confirmation Request
  orderSummary: (orderDraft) => {
    const unitPrice = orderDraft.product.price.toFixed(2);
    const total = (orderDraft.product.price * orderDraft.quantity).toFixed(2);

    return [
      `📋 *ORDER SUMMARY & CONFIRMATION*`,
      `────────────────────────`,
      `🛍️ *Item:* ${orderDraft.product.name}`,
      `🔢 *Qty:* ${orderDraft.quantity} @ $${unitPrice}`,
      `💰 *Total Amount:* *$${total}*`,
      ``,
      `👤 *Customer:* ${orderDraft.customer.name}`,
      `📱 *Phone:* ${orderDraft.customer.phone}`,
      `🏠 *Delivery To:* ${orderDraft.customer.address}`,
      `────────────────────────`,
      `⚠️ *Please confirm your order:*`,
      `👉 Reply *CONFIRM* (or *1*) to place your order`,
      `👉 Reply *CANCEL* (or *2*) to discard this order`
    ].join('\n');
  },

  // 8. Order Confirmed Success
  orderConfirmed: (order, sheetsExported = false) => {
    return [
      `🎉 *ORDER CONFIRMED!*`,
      `Thank you for shopping with WA.Shop!`,
      ``,
      `🆔 *Order ID:* *${order.id}*`,
      `📦 *Status:* *${order.status}*`,
      `💰 *Total:* *$${order.total.toFixed(2)}*`,
      ``,
      `Our team is preparing your package for dispatch. You can track this order at any time by replying:`,
      `*STATUS ${order.id}*`,
      sheetsExported ? `\n_📊 Order synced with Google Sheets._` : ``,
      ``,
      `Reply *MENU* to browse more items.`
    ].join('\n');
  },

  // 9. Order Cancelled
  orderCancelled: () => {
    return [
      `❌ *Order Cancelled.*`,
      `Your pending order was discarded and no charges were made.`,
      ``,
      `Reply *MENU* or *CATALOG* whenever you're ready to start again!`
    ].join('\n');
  },

  // 10. Order Status Result
  orderStatus: (order) => {
    const statusEmojis = {
      PENDING: '⏳',
      PROCESSING: '⚙️',
      SHIPPED: '🚚',
      DELIVERED: '✅',
      CANCELLED: '❌'
    };

    const emoji = statusEmojis[order.status] || '📦';
    const date = new Date(order.createdAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });

    return [
      `🔍 *ORDER STATUS DETAILS*`,
      `────────────────────────`,
      `🆔 *Order ID:* *${order.id}*`,
      `${emoji} *Status:* *${order.status}*`,
      `🛍️ *Product:* ${order.product.name} (x${order.quantity})`,
      `💰 *Total:* $${order.total.toFixed(2)}`,
      `📅 *Placed on:* ${date}`,
      `🏠 *Delivery Address:* ${order.customer.address}`,
      `────────────────────────`,
      `_Reply *MENU* to return to main options._`
    ].join('\n');
  },

  // 11. Order Not Found
  orderNotFound: (queryId) => {
    return [
      `🔍 Order ID "*${queryId}*" was not found in our system.`,
      `Please check the spelling or format (e.g. *WA-1234*).`,
      ``,
      `Reply *STATUS <orderId>* to try again, or *MENU* to go back.`
    ].join('\n');
  },

  // 12. Support Info
  supportInfo: () => {
    return [
      `💬 *WA.Shop Customer Support*`,
      `Need help with an ongoing order or have a question?`,
      ``,
      `📧 Email: *support@washop.demo*`,
      `🕒 Working Hours: Mon-Fri, 9:00 AM - 6:00 PM`,
      ``,
      `Reply *MENU* to return to the main menu.`
    ].join('\n');
  },

  // 13. Invalid Input / Help
  invalidInput: (currentState, customHint = '') => {
    let hint = customHint;
    if (!hint) {
      switch (currentState) {
        case 'AWAITING_PRODUCT':
          hint = `Please reply with a valid product number (e.g., *1*) from the catalog.`;
          break;
        case 'AWAITING_QUANTITY':
          hint = `Please enter a valid positive number for quantity.`;
          break;
        case 'AWAITING_NAME':
          hint = `Please enter your full name (minimum 2 characters).`;
          break;
        case 'AWAITING_PHONE':
          hint = `Please enter a valid phone number (at least 7 digits).`;
          break;
        case 'AWAITING_ADDRESS':
          hint = `Please provide your delivery address (street, city).`;
          break;
        case 'AWAITING_CONFIRMATION':
          hint = `Please reply *CONFIRM* to place the order, or *CANCEL* to discard it.`;
          break;
        default:
          hint = `Reply *MENU* or *CATALOG* to see available options.`;
      }
    }

    return [
      `⚠️ *I didn't quite catch that.*`,
      hint,
      ``,
      `_Type *RESTART* at any time to start fresh._`
    ].join('\n');
  }
};
