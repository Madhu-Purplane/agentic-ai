import React from 'react';
import ChatBot from 'react-chatbotify';
import axios from 'axios';

const ShopMateChatbot = () => {
    // Track conversation history
    const historyRef = React.useRef([]);

    // 1. Define the API call handler
    const fetchAgentAnswer = async (params) => {
        try {
            const userQuestion = params.userInput;
            const priorHistory = [...historyRef.current];

            // Add user message to history
            historyRef.current.push({ role: 'user', content: userQuestion });

            const response = await axios.post('http://localhost:3001/api/ai/agent', {
                message: userQuestion,
                history: priorHistory
            });

            const botAnswer = response.data.answer;

            // Add bot answer to history
            historyRef.current.push({ role: 'model', content: botAnswer });

            return botAnswer;
        } catch (error) {
            console.error("Chatbot API Error:", error);
            return "I apologize, but I'm having trouble connecting right now. Please try again later.";
        }
    }

    // 2. Define the flow
    const flow = {
        start: {
            message: "Hi! I'm your ShopMATE assistant. Ask me about order statuses, products, or our refund policy!",
            path: "loop"
        },
        loop: {
            message: fetchAgentAnswer,
            path: "loop"
        }
    };

    return (
        <ChatBot flow={flow} />
    );
};

export default ShopMateChatbot;
