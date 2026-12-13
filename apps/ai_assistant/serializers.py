from rest_framework import serializers
from .models import Conversation, Message, DocumentScan, AIUsageLog


class MessageSerializer(serializers.ModelSerializer):
    """Serializer pour les messages"""
    action_results = serializers.SerializerMethodField()
    feedback = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = ['id', 'role', 'content', 'created_at', 'metadata', 'tool_calls', 'action_results', 'feedback']
        read_only_fields = ['id', 'created_at']

    def get_action_results(self, obj):
        """Récupère les action_results depuis metadata"""
        if obj.metadata and isinstance(obj.metadata, dict):
            return obj.metadata.get('action_results', [])
        return []

    def get_feedback(self, obj):
        """Feedback existant sur ce message (les conversations sont mono-utilisateur)."""
        fb = obj.feedbacks.first()
        if fb is None:
            return None
        return {'rating': fb.rating, 'comment': fb.comment}


class ConversationSerializer(serializers.ModelSerializer):
    """Serializer pour les conversations"""
    message_count = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = [
            'id', 'title', 'created_at', 'last_message_at',
            'message_count', 'last_message', 'is_active'
        ]
        read_only_fields = ['id', 'created_at', 'last_message_at']

    def get_message_count(self, obj):
        return obj.messages.count()

    def get_last_message(self, obj):
        last_msg = obj.messages.order_by('-created_at').first()
        if last_msg:
            return {
                'content': last_msg.content[:100] + '...' if len(last_msg.content) > 100 else last_msg.content,
                'role': last_msg.role,
                'created_at': last_msg.created_at
            }
        return None


class DocumentScanSerializer(serializers.ModelSerializer):
    """Serializer pour les documents scannés"""
    class Meta:
        model = DocumentScan
        fields = [
            'id', 'document_type', 'original_filename', 'ocr_text',
            'extracted_data', 'ai_analysis', 'is_processed', 'is_auto_created',
            'created_entity_type', 'created_entity_id', 'created_at', 'processed_at'
        ]
        read_only_fields = ['id', 'created_at', 'processed_at']


class ChatRequestSerializer(serializers.Serializer):
    """Serializer pour les requêtes de chat.

    `page` / `context` : contexte d'interface envoyé par le panneau IA contextuel
    (ContextualAIPanel) pour améliorer la pertinence des réponses.
    `confirmation_data` : soit l'ancien format ({force_create, entity_type, ...}),
    soit le nouveau format structuré ({token, choice}) pour la confirmation par token.
    """
    message = serializers.CharField(required=True, max_length=2000)
    conversation_id = serializers.UUIDField(required=False, allow_null=True)
    confirmation_data = serializers.JSONField(required=False, allow_null=True)
    page = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=200)
    context = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=200)
    # Langue de l'interface (i18next) : sert de repli quand la langue du
    # message lui-même ne peut pas être détectée (« ok », « 12 »...).
    lang = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=10)


class DocumentAnalysisSerializer(serializers.Serializer):
    """Serializer pour l'analyse de documents"""
    text = serializers.CharField(required=True)
    document_type = serializers.ChoiceField(
        choices=['invoice', 'purchase_order', 'supplier_list'],
        default='invoice'
    )
    auto_create = serializers.BooleanField(default=False)


class AIUsageLogSerializer(serializers.ModelSerializer):
    """Serializer pour les logs d'utilisation AI"""
    user_name = serializers.CharField(source='user.username', read_only=True)
    user_full_name = serializers.SerializerMethodField()

    class Meta:
        model = AIUsageLog
        fields = [
            'id', 'user', 'user_name', 'user_full_name', 'organization',
            'conversation', 'prompt_tokens', 'completion_tokens', 'total_tokens',
            'estimated_cost', 'action_type', 'model_used', 'response_time_ms',
            'created_at'
        ]
        read_only_fields = ['id', 'created_at']

    def get_user_full_name(self, obj):
        if obj.user.first_name and obj.user.last_name:
            return f"{obj.user.first_name} {obj.user.last_name}"
        return obj.user.username