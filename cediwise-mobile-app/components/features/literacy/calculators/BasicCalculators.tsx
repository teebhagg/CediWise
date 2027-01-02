import {
  calculateBudget, calculateCashFlow, calculateLoanAmortization, calculatePayeSsnit, calculateSavingsGoal, payeBandsFromTaxConfig,
} from "@/calculators";
import { parseCediAmount } from "@/calculators/literacy-extras";
import { useTaxConfig } from "@/hooks/useTaxConfig";
import { MAX_MONTHS, money, parseMonths, parsePercent } from "@/utils/calculatorInput";
import { plural } from "@/utils/moneyProjects/format";
import { useState } from "react";
import { Text } from "react-native";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { AMOUNT_ERROR, CalcChoice, CalcField, CalcResult, CalculatorScreen, errorFor } from "./CalculatorParts";

const MONTHS_ERROR = `Enter a whole number of months, from 1 to ${MAX_MONTHS}.`;

export function BudgetBuilder() {
  const [income, setIncome] = useState("");
  const amount = parseCediAmount(income);
  const split = amount ? calculateBudget({ monthlyIncome: amount }) : null;
  return (
    <CalculatorScreen
      title="Budget builder"
      intro="Split what you take home each month with the 50/30/20 rule."
      note="The rule is a starting point. If rent, food and transport take more than half of your income, change the split to fit."
    >
      <CalcField label="Monthly take-home income (₵)" value={income} onChange={setIncome} error={errorFor(income, amount, AMOUNT_ERROR)} />
      {split ? (
        <CalcResult
          label="Save each month (20%)"
          value={money(split.savingsAmount)}
          rows={[
            { label: "Needs (50%)", value: money(split.needsAmount) },
            { label: "Wants (30%)", value: money(split.wantsAmount) },
          ]}
        />
      ) : null}
    </CalculatorScreen>
  );
}

export function PayeCalculator() {
  const [salary, setSalary] = useState("");
  const taxConfig = useTaxConfig();
  const amount = parseCediAmount(salary);
  const pay = amount
    ? calculatePayeSsnit({
        grossSalary: amount,
        ssnitRate: taxConfig.employee_ssnit_rate,
        ssnitMonthlyCap: taxConfig.ssnit_monthly_cap,
        payeBands: payeBandsFromTaxConfig(taxConfig),
      })
    : null;
  return (
    <CalculatorScreen
      title="PAYE and SSNIT"
      intro="See what comes off your salary before it reaches you."
      note="An estimate for a resident employee. It leaves out allowances, tax reliefs and other deductions, so check it against your payslip or with GRA."
    >
      <CalcField label="Monthly gross salary (₵)" value={salary} onChange={setSalary} error={errorFor(salary, amount, AMOUNT_ERROR)} />
      {pay ? (
        <CalcResult
          label="You take home"
          value={money(pay.netSalary)}
          rows={[
            { label: `SSNIT (${Number((taxConfig.employee_ssnit_rate * 100).toFixed(2))}%)`, value: money(pay.ssnitAmount) },
            { label: "PAYE income tax", value: money(pay.payeAmount) },
          ]}
        />
      ) : null}
    </CalculatorScreen>
  );
}

export function SavingsGoalPlanner() {
  const [target, setTarget] = useState("");
  const [known, setKnown] = useState<"months" | "amount">("months");
  const [months, setMonths] = useState("");
  const [monthly, setMonthly] = useState("");
  const targetValue = parseCediAmount(target);
  const monthsValue = parseMonths(months);
  const monthlyValue = parseCediAmount(monthly);

  const plan = !targetValue
    ? null
    : known === "months"
      ? monthsValue ? calculateSavingsGoal({ targetAmount: targetValue, monthsToGoal: monthsValue }) : null
      : monthlyValue ? calculateSavingsGoal({ targetAmount: targetValue, monthlyContribution: monthlyValue }) : null;
  const tooLong = plan !== null && known === "amount" && plan.finalAmount < plan.targetAmount;

  return (
    <CalculatorScreen
      title="Savings goal"
      intro="Find out what to put aside, or how long it will take."
      note="This does not include interest or rising prices."
    >
      <CalcField label="How much do you need? (₵)" value={target} onChange={setTarget} error={errorFor(target, targetValue, AMOUNT_ERROR)} />
      <CalcChoice
        label="What do you know already?"
        value={known}
        onChange={setKnown}
        options={[{ value: "months", label: "When I need it" }, { value: "amount", label: "What I can save" }]}
      />
      {known === "months" ? (
        <CalcField whole label="Months until you need it" value={months} onChange={setMonths} error={errorFor(months, monthsValue, MONTHS_ERROR)} />
      ) : (
        <CalcField label="What you can save each month (₵)" value={monthly} onChange={setMonthly} error={errorFor(monthly, monthlyValue, AMOUNT_ERROR)} />
      )}
      {tooLong ? (
        <Text accessibilityLiveRegion="polite" style={projectStyles.body}>That would take more than 50 years. Try saving more each month.</Text>
      ) : plan ? (
        known === "months"
          ? <CalcResult label="Put aside each month" value={money(plan.monthlyContribution)} />
          : <CalcResult label="You’ll get there in" value={plural(plan.monthsToGoal, "month")} />
      ) : null}
    </CalculatorScreen>
  );
}

export function LoanCalculator() {
  const [principal, setPrincipal] = useState("");
  const [rate, setRate] = useState("");
  const [term, setTerm] = useState("");
  const amount = parseCediAmount(principal);
  const rateValue = parsePercent(rate, 1000);
  const termValue = parseMonths(term);
  const loan = amount && rateValue !== null && termValue
    ? calculateLoanAmortization({ principal: amount, annualInterestRate: rateValue / 100, termMonths: termValue })
    : null;
  return (
    <CalculatorScreen
      title="Loan repayments"
      intro="See the monthly payment and what the loan really costs."
      note="This assumes the same payment every month and interest on what you still owe. It leaves out fees and insurance, so ask the lender for the total cost."
    >
      <CalcField label="Loan amount (₵)" value={principal} onChange={setPrincipal} error={errorFor(principal, amount, AMOUNT_ERROR)} />
      <CalcField label="Interest for a year (%)" value={rate} onChange={setRate} error={errorFor(rate, rateValue, "Enter a yearly rate, like 30.")} />
      <CalcField whole label="Months to repay" value={term} onChange={setTerm} error={errorFor(term, termValue, MONTHS_ERROR)} />
      {loan && amount ? (
        <CalcResult
          label="Pay each month"
          value={money(loan.monthlyPayment)}
          rows={[
            { label: "Interest in total", value: money(loan.totalInterest) },
            { label: "Paid back in total", value: money(amount + loan.totalInterest) },
          ]}
        />
      ) : null}
    </CalculatorScreen>
  );
}

export function CashFlowCalculator() {
  const [income, setIncome] = useState("");
  const [fixed, setFixed] = useState("");
  const [variable, setVariable] = useState("");
  const [months, setMonths] = useState("6");
  const incomeValue = parseCediAmount(income);
  const fixedValue = fixed.trim() === "" ? 0 : parseCediAmount(fixed);
  const variableValue = variable.trim() === "" ? 0 : parsePercent(variable, 1000);
  const monthsValue = parseMonths(months, 120);
  const flow = incomeValue && fixedValue !== null && variableValue !== null && monthsValue
    ? calculateCashFlow({ monthlyIncome: incomeValue, fixedExpenses: fixedValue, variableExpensePct: variableValue / 100, months: monthsValue })
    : null;
  return (
    <CalculatorScreen
      title="Cash flow"
      intro="Check whether your business has money left after its costs."
      note="This assumes every month is the same. Late payments and slow months will change it."
    >
      <CalcField label="Monthly sales (₵)" value={income} onChange={setIncome} error={errorFor(income, incomeValue, AMOUNT_ERROR)} />
      <CalcField label="Fixed costs a month, like rent (₵)" value={fixed} onChange={setFixed} error={errorFor(fixed, fixedValue, AMOUNT_ERROR)} />
      <CalcField label="Costs that grow with sales (% of sales)" value={variable} onChange={setVariable} error={errorFor(variable, variableValue, "Enter a percentage, like 30.")} />
      <CalcField whole label="Months to look ahead" value={months} onChange={setMonths} error={errorFor(months, monthsValue, "Enter a whole number of months, from 1 to 120.")} />
      {flow && monthsValue ? (
        <CalcResult
          label={flow.averageMonthlyNet < 0 ? "Short each month" : "Left each month"}
          value={money(flow.averageMonthlyNet)}
          negative={flow.averageMonthlyNet < 0}
          rows={[{ label: `After ${plural(monthsValue, "month")}`, value: money(flow.totalNetOverPeriod) }]}
        />
      ) : null}
    </CalculatorScreen>
  );
}
