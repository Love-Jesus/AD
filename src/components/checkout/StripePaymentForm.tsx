import React, { useState } from 'react';
import { 
  useStripe, 
  useElements, 
  CardNumberElement, 
  CardExpiryElement, 
  CardCvcElement 
} from '@stripe/react-stripe-js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface StripePaymentFormProps {
  amount: number;
  currency: string;
  onSuccess: (paymentMethodId: string) => void;
  onError: (error: string) => void;
  isYearly: boolean;
  planName: string;
  ctaLabel?: string;
}

const StripePaymentForm: React.FC<StripePaymentFormProps> = ({
  onSuccess,
  onError,
  ctaLabel = 'Pay now',
}) => {
  const stripe = useStripe();
  const elements = useElements();
  
  // Form state
  const [name, setName] = useState('');
  const [country, setCountry] = useState('Portugal');
  const [addressLine1, setAddressLine1] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [generalError, setGeneralError] = useState('');

  // Card element styling to match Intercom's dark theme
  const cardElementStyle = {
    style: {
      base: {
        fontSize: '16px',
        color: '#ffffff',
        backgroundColor: 'transparent',
        fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        '::placeholder': {
          color: '#9ca3af',
        },
      },
      invalid: {
        color: '#ef4444',
        iconColor: '#ef4444',
      },
    },
  };

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) {
      return;
    }

    if (!name.trim()) {
      setGeneralError('Full name is required');
      return;
    }

    setIsProcessing(true);
    setGeneralError('');

    // Get the card elements
    const cardNumberElement = elements.getElement(CardNumberElement);

    if (!cardNumberElement) {
      setGeneralError('Card elements not found');
      setIsProcessing(false);
      return;
    }

    try {
      // Create payment method with billing details
      const { error, paymentMethod } = await stripe.createPaymentMethod({
        type: 'card',
        card: cardNumberElement,
        billing_details: {
          name,
          address: {
            line1: addressLine1 || undefined,
            country: country === 'Portugal' ? 'PT' : 'US',
          },
        },
      });

      if (error) {
        setGeneralError(error.message || 'An error occurred with your payment');
        setIsProcessing(false);
        return;
      }

      if (paymentMethod) {
        onSuccess(paymentMethod.id);
      } else {
        onError('Failed to create payment method');
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'An unexpected error occurred';
      onError(errorMessage);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Card Number */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Card number</label>
        <div className="bg-gray-800 border border-gray-600 rounded-lg p-4 focus-within:border-orange-500 focus-within:ring-1 focus-within:ring-orange-500">
          <CardNumberElement options={cardElementStyle} />
          <div className="flex justify-end mt-2">
            <div className="flex gap-2">
              <div className="w-8 h-5 bg-blue-600 rounded text-white text-xs flex items-center justify-center font-bold">VISA</div>
              <div className="w-8 h-5 bg-red-500 rounded text-white text-xs flex items-center justify-center font-bold">MC</div>
            </div>
          </div>
        </div>
      </div>

      {/* Expiry and CVC */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">Expiration date</label>
          <div className="bg-gray-800 border border-gray-600 rounded-lg p-4 focus-within:border-orange-500 focus-within:ring-1 focus-within:ring-orange-500">
            <CardExpiryElement options={cardElementStyle} />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">Security code</label>
          <div className="bg-gray-800 border border-gray-600 rounded-lg p-4 focus-within:border-orange-500 focus-within:ring-1 focus-within:ring-orange-500">
            <CardCvcElement options={cardElementStyle} />
            <div className="flex justify-end mt-1">
              <div className="w-6 h-4 bg-gray-600 rounded text-white text-xs flex items-center justify-center">123</div>
            </div>
          </div>
        </div>
      </div>

      {/* Full Name */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Full name</label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter your full name"
          className="bg-gray-800 border-gray-600 text-white placeholder-gray-400 focus:border-orange-500 focus:ring-orange-500"
        />
      </div>

      {/* Country */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Country or region</label>
        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="w-full bg-gray-800 border border-gray-600 rounded-lg p-3 text-white focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
        >
          <option value="Portugal">Portugal</option>
          <option value="United States">United States</option>
          <option value="United Kingdom">United Kingdom</option>
          <option value="Germany">Germany</option>
          <option value="France">France</option>
          <option value="Spain">Spain</option>
          <option value="Italy">Italy</option>
          <option value="Netherlands">Netherlands</option>
          <option value="Canada">Canada</option>
          <option value="Australia">Australia</option>
        </select>
      </div>

      {/* Address Line 1 */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Address line 1</label>
        <Input
          value={addressLine1}
          onChange={(e) => setAddressLine1(e.target.value)}
          placeholder="Enter your address"
          className="bg-gray-800 border-gray-600 text-white placeholder-gray-400 focus:border-orange-500 focus:ring-orange-500"
        />
      </div>

      {/* VAT Number (Optional) */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">VAT number (optional)</label>
        <Input
          value={vatNumber}
          onChange={(e) => setVatNumber(e.target.value)}
          placeholder="PT123456789"
          className="bg-gray-800 border-gray-600 text-white placeholder-gray-400 focus:border-orange-500 focus:ring-orange-500"
        />
      </div>

      {/* Error Message */}
      {generalError && (
        <div className="p-4 bg-red-900/20 border border-red-500 rounded-lg">
          <p className="text-red-400 text-sm">{generalError}</p>
        </div>
      )}

      {/* Submit Button */}
      <div className="pt-4">
        <Button
          type="submit"
          className="w-full bg-gray-200 hover:bg-gray-300 text-gray-900 font-semibold py-4 rounded-full text-lg"
          disabled={isProcessing || !stripe}
        >
          {isProcessing
            ? 'Processing...'
            : ctaLabel}
        </Button>
      </div>
    </form>
  );
};

export default StripePaymentForm;
