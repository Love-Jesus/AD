import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Widget, defaultWidget } from "./widget-types";

type WidgetEditorProps = {
  widget?: Widget;
  onSave: (widget: Widget) => void;
  onCancel: () => void;
};

export function WidgetEditor({ widget, onSave, onCancel }: WidgetEditorProps) {
  const baseWidget = useMemo(() => ({ ...defaultWidget, ...(widget || {}) }), [widget]);
  const [name, setName] = useState(baseWidget.name);
  const [title, setTitle] = useState(baseWidget.content.title);
  const [description, setDescription] = useState(baseWidget.content.description);

  const handleSave = () => {
    onSave({
      ...baseWidget,
      name,
      content: {
        ...baseWidget.content,
        title,
        description,
      },
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{widget?.id ? "Edit Widget" : "Create Widget"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">Name</label>
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Title</label>
          <Input value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Description</label>
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
          />
        </div>
      </CardContent>
      <CardFooter className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
        <Button onClick={handleSave}>Save</Button>
      </CardFooter>
    </Card>
  );
}
