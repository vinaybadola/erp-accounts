import React, { Suspense } from 'react';
import SelfUseOrdersComp from '@/modules/customers/billing/self-use-orders/SelfUseOrdersComp';

const SelfUseOrdersPage = () => (
  <Suspense fallback={<div>Loading...</div>}>
    <SelfUseOrdersComp />
  </Suspense>
);

export default SelfUseOrdersPage;
