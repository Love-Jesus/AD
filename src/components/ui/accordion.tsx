import * as React from "react"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "@/lib/utils"

// Context to manage accordion state
const AccordionContext = React.createContext<{
  value: string | string[] | undefined
  onValueChange: (value: string) => void
  type: "single" | "multiple"
  collapsible: boolean
}>({
  value: undefined,
  onValueChange: () => {},
  type: "single",
  collapsible: false
})

// Item context to pass value to trigger and content
const AccordionItemContext = React.createContext<{ value: string }>({
  value: ""
})

interface AccordionProps extends React.HTMLAttributes<HTMLDivElement> {
  type?: "single" | "multiple"
  collapsible?: boolean
  value?: string | string[]
  onValueChange?: (value: string) => void
  defaultValue?: string | string[]
}

function Accordion({
  children,
  type = "single",
  collapsible = false,
  value,
  onValueChange,
  defaultValue,
  className,
  ...props
}: AccordionProps) {
  // State for controlled or uncontrolled accordion
  const [internalValue, setInternalValue] = React.useState<string | string[]>(
    defaultValue || (type === "multiple" ? [] : "")
  )
  
  // Use external value if provided (controlled), otherwise use internal state
  const currentValue = value !== undefined ? value : internalValue
  
  // Handle value change
  const handleValueChange = React.useCallback((itemValue: string) => {
    const handleChange = (prevValue: string | string[]) => {
      if (type === "multiple") {
        const prevArray = Array.isArray(prevValue) ? prevValue : []
        if (prevArray.includes(itemValue)) {
          return prevArray.filter(v => v !== itemValue)
        } else {
          return [...prevArray, itemValue]
        }
      } else {
        if (prevValue === itemValue && collapsible) {
          return ""
        }
        return itemValue
      }
    }
    
    if (onValueChange) {
      const newValue = handleChange(currentValue)
      if (typeof newValue === "string") {
        onValueChange(newValue)
      }
    } else {
      setInternalValue(prev => handleChange(prev))
    }
  }, [type, collapsible, currentValue, onValueChange])
  
  return (
    <AccordionContext.Provider
      value={{
        value: currentValue,
        onValueChange: handleValueChange,
        type,
        collapsible
      }}
    >
      <div data-slot="accordion" className={cn("", className)} {...props}>
        {children}
      </div>
    </AccordionContext.Provider>
  )
}

interface AccordionItemProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string
  disabled?: boolean
}

function AccordionItem({
  children,
  className,
  value,
  disabled = false,
  ...props
}: AccordionItemProps) {
  return (
    <AccordionItemContext.Provider value={{ value }}>
      <div
        data-slot="accordion-item"
        data-disabled={disabled ? "" : undefined}
        className={cn("border-b last:border-b-0", className)}
        {...props}
      >
        {children}
      </div>
    </AccordionItemContext.Provider>
  )
}

interface AccordionTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode
}

function AccordionTrigger({
  children,
  className,
  disabled,
  ...props
}: AccordionTriggerProps) {
  const { value: contextValue, onValueChange } = React.useContext(AccordionContext)
  const { value: itemValue } = React.useContext(AccordionItemContext)
  
  // Check if this item is expanded
  const isExpanded = Array.isArray(contextValue)
    ? contextValue.includes(itemValue)
    : contextValue === itemValue
  
  return (
    <div className="flex">
      <button
        type="button"
        data-slot="accordion-trigger"
        data-state={isExpanded ? "open" : "closed"}
        disabled={disabled}
        onClick={() => onValueChange(itemValue)}
        className={cn(
          "focus-visible:border-ring focus-visible:ring-ring/50 flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-all outline-none hover:underline focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50",
          className
        )}
        {...props}
      >
        {children}
        <ChevronDownIcon 
          className={cn(
            "text-muted-foreground pointer-events-none size-4 shrink-0 translate-y-0.5 transition-transform duration-200",
            isExpanded && "rotate-180"
          )} 
        />
      </button>
    </div>
  )
}

interface AccordionContentProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode
  forceMount?: boolean
}

function AccordionContent({
  children,
  className,
  forceMount,
  ...props
}: AccordionContentProps) {
  const { value: contextValue } = React.useContext(AccordionContext)
  const { value: itemValue } = React.useContext(AccordionItemContext)
  
  // Check if this content should be shown
  const isExpanded = Array.isArray(contextValue)
    ? contextValue.includes(itemValue)
    : contextValue === itemValue
  
  // Don't render if not expanded and not forced to mount
  if (!isExpanded && !forceMount) {
    return null
  }
  
  return (
    <div
      data-slot="accordion-content"
      data-state={isExpanded ? "open" : "closed"}
      className={cn(
        "overflow-hidden text-sm",
        isExpanded ? "animate-accordion-down" : "animate-accordion-up",
        !isExpanded && !forceMount && "hidden"
      )}
      {...props}
    >
      <div className={cn("pt-0 pb-4", className)}>
        {children}
      </div>
    </div>
  )
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
